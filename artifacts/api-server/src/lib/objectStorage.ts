import { Storage, File } from "@google-cloud/storage";
import { Readable } from "stream";
import { randomUUID } from "crypto";
import path from "path";
import { and, eq, like, lt } from "drizzle-orm";
import { db, cmsSettings } from "@workspace/db";
import {
  ObjectAclPolicy,
  ObjectPermission,
  canAccessObject,
  getObjectAclPolicy,
  setObjectAclPolicy,
} from "./objectAcl";

const REPLIT_SIDECAR_ENDPOINT = "http://127.0.0.1:1106";

export const objectStorageClient = new Storage({
  credentials: {
    audience: "replit",
    subject_token_type: "access_token",
    token_url: `${REPLIT_SIDECAR_ENDPOINT}/token`,
    type: "external_account",
    credential_source: {
      url: `${REPLIT_SIDECAR_ENDPOINT}/credential`,
      format: {
        type: "json",
        subject_token_field_name: "access_token",
      },
    },
    universe_domain: "googleapis.com",
  },
  projectId: "",
});

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

export interface PendingUploadMeta {
  ownerId: string;
  contentType: string;
  size: number;
  createdAt: number;
}

const PENDING_UPLOAD_TTL_MS = 24 * 60 * 60 * 1000;
const PENDING_UPLOAD_KEY_PREFIX = "__storage_upload:";
// Dev-only fallback when DATABASE_URL is not configured (local mock DB).
const devMemoryPendingUploads = new Map<string, PendingUploadMeta>();

async function pruneExpiredPendingUploads(): Promise<void> {
  if (!process.env.DATABASE_URL?.trim()) {
    const cutoff = Date.now() - PENDING_UPLOAD_TTL_MS;
    for (const [key, meta] of devMemoryPendingUploads.entries()) {
      if (meta.createdAt < cutoff) {
        devMemoryPendingUploads.delete(key);
      }
    }
    return;
  }

  const cutoffDate = new Date(Date.now() - PENDING_UPLOAD_TTL_MS);
  try {
    await db
      .delete(cmsSettings)
      .where(
        and(
          like(cmsSettings.key, `${PENDING_UPLOAD_KEY_PREFIX}%`),
          lt(cmsSettings.updatedAt, cutoffDate),
        ),
      );
  } catch {
    // Best-effort cleanup
  }
}

export class ObjectStorageService {
  constructor() {}

  async registerPendingUpload(
    objectPath: string,
    meta: Omit<PendingUploadMeta, "createdAt">,
  ): Promise<void> {
    const record: PendingUploadMeta = { ...meta, createdAt: Date.now() };
    await pruneExpiredPendingUploads();

    if (!process.env.DATABASE_URL?.trim()) {
      devMemoryPendingUploads.set(objectPath, record);
      return;
    }

    const key = `${PENDING_UPLOAD_KEY_PREFIX}${objectPath}`;
    const valueJson = JSON.stringify(record);
    await db
      .insert(cmsSettings)
      .values({ key, valueJson, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: cmsSettings.key,
        set: { valueJson, updatedAt: new Date() },
      });
  }

  async getPendingUpload(objectPath: string): Promise<PendingUploadMeta | null> {
    if (!process.env.DATABASE_URL?.trim()) {
      const mem = devMemoryPendingUploads.get(objectPath);
      if (!mem) return null;
      if (Date.now() - mem.createdAt > PENDING_UPLOAD_TTL_MS) {
        devMemoryPendingUploads.delete(objectPath);
        return null;
      }
      return mem;
    }

    const key = `${PENDING_UPLOAD_KEY_PREFIX}${objectPath}`;
    const [row] = await db
      .select()
      .from(cmsSettings)
      .where(eq(cmsSettings.key, key));
    if (!row) return null;

    try {
      const meta = JSON.parse(row.valueJson) as PendingUploadMeta;
      if (Date.now() - meta.createdAt > PENDING_UPLOAD_TTL_MS) {
        await db.delete(cmsSettings).where(eq(cmsSettings.key, key)).catch(() => {});
        return null;
      }
      return meta;
    } catch {
      return null;
    }
  }

  getPublicObjectSearchPaths(): Array<string> {
    const pathsStr = process.env.PUBLIC_OBJECT_SEARCH_PATHS || "";
    const paths = Array.from(
      new Set(
        pathsStr
          .split(",")
          .map((p) => p.trim())
          .filter((p) => p.length > 0)
      )
    );
    if (paths.length === 0) {
      throw new Error(
        "PUBLIC_OBJECT_SEARCH_PATHS not set. Create a bucket in 'Object Storage' " +
          "tool and set PUBLIC_OBJECT_SEARCH_PATHS env var (comma-separated paths)."
      );
    }
    return paths;
  }

  getPrivateObjectDir(): string {
    const dir = process.env.PRIVATE_OBJECT_DIR || "";
    if (!dir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          "tool and set PRIVATE_OBJECT_DIR env var."
      );
    }
    return dir;
  }

  async searchPublicObject(filePath: string): Promise<File | null> {
    const normalized = path.posix.normalize(filePath).replace(/^\/+/, "");
    if (!normalized || normalized.startsWith("..") || normalized.includes("..")) {
      return null;
    }

    for (const searchPath of this.getPublicObjectSearchPaths()) {
      const fullPath = `${searchPath}/${normalized}`;

      const { bucketName, objectName } = parseObjectPath(fullPath);
      const bucket = objectStorageClient.bucket(bucketName);
      const file = bucket.file(objectName);

      const [exists] = await file.exists();
      if (exists) {
        return file;
      }
    }

    return null;
  }

  async downloadObject(file: File, cacheTtlSec: number = 3600): Promise<Response> {
    const [metadata] = await file.getMetadata();
    const aclPolicy = await getObjectAclPolicy(file);
    const isPublic = aclPolicy?.visibility === "public";

    const nodeStream = file.createReadStream();
    const webStream = Readable.toWeb(nodeStream) as ReadableStream;

    const headers: Record<string, string> = {
      "Content-Type": (metadata.contentType as string) || "application/octet-stream",
      "Cache-Control": `${isPublic ? "public" : "private"}, max-age=${cacheTtlSec}`,
    };
    if (metadata.size) {
      headers["Content-Length"] = String(metadata.size);
    }

    return new Response(webStream, { headers });
  }

  async getObjectEntityUploadURL(): Promise<string> {
    const privateObjectDir = this.getPrivateObjectDir();
    if (!privateObjectDir) {
      throw new Error(
        "PRIVATE_OBJECT_DIR not set. Create a bucket in 'Object Storage' " +
          "tool and set PRIVATE_OBJECT_DIR env var."
      );
    }

    const objectId = randomUUID();
    const fullPath = `${privateObjectDir}/uploads/${objectId}`;

    const { bucketName, objectName } = parseObjectPath(fullPath);

    return signObjectURL({
      bucketName,
      objectName,
      method: "PUT",
      ttlSec: 900,
    });
  }

  async getObjectEntityFile(objectPath: string): Promise<File> {
    const normalized = path.posix.normalize(objectPath);
    if (!normalized.startsWith("/objects/") || normalized.includes("..")) {
      throw new ObjectNotFoundError();
    }

    const parts = normalized.slice(1).split("/");
    if (parts.length < 2) {
      throw new ObjectNotFoundError();
    }

    const entityId = parts.slice(1).join("/");
    let entityDir = this.getPrivateObjectDir();
    if (!entityDir.endsWith("/")) {
      entityDir = `${entityDir}/`;
    }
    const objectEntityPath = `${entityDir}${entityId}`;
    const { bucketName, objectName } = parseObjectPath(objectEntityPath);
    const bucket = objectStorageClient.bucket(bucketName);
    const objectFile = bucket.file(objectName);
    const [exists] = await objectFile.exists();
    if (!exists) {
      throw new ObjectNotFoundError();
    }
    return objectFile;
  }

  normalizeObjectEntityPath(rawPath: string): string {
    if (!rawPath.startsWith("https://storage.googleapis.com/")) {
      return rawPath;
    }

    const url = new URL(rawPath);
    const rawObjectPath = url.pathname;

    let objectEntityDir = this.getPrivateObjectDir();
    if (!objectEntityDir.endsWith("/")) {
      objectEntityDir = `${objectEntityDir}/`;
    }

    if (!rawObjectPath.startsWith(objectEntityDir)) {
      return rawObjectPath;
    }

    const entityId = rawObjectPath.slice(objectEntityDir.length);
    return `/objects/${entityId}`;
  }

  async trySetObjectEntityAclPolicy(
    rawPath: string,
    aclPolicy: ObjectAclPolicy
  ): Promise<string> {
    const normalizedPath = this.normalizeObjectEntityPath(rawPath);
    if (!normalizedPath.startsWith("/")) {
      return normalizedPath;
    }

    const objectFile = await this.getObjectEntityFile(normalizedPath);
    await setObjectAclPolicy(objectFile, aclPolicy);
    return normalizedPath;
  }

  async canAccessObjectEntity({
    userId,
    userRole,
    objectFile,
    requestedPermission,
  }: {
    userId?: string;
    userRole?: string;
    objectFile: File;
    requestedPermission?: ObjectPermission;
  }): Promise<boolean> {
    return canAccessObject({
      userId,
      userRole,
      objectFile,
      requestedPermission: requestedPermission ?? ObjectPermission.READ,
    });
  }
}

function parseObjectPath(objectPathInput: string): {
  bucketName: string;
  objectName: string;
} {
  if (!objectPathInput.startsWith("/")) {
    objectPathInput = `/${objectPathInput}`;
  }
  const pathParts = objectPathInput.split("/");
  if (pathParts.length < 3) {
    throw new Error("Invalid path: must contain at least a bucket name");
  }

  const bucketName = pathParts[1];
  const objectName = pathParts.slice(2).join("/");

  return {
    bucketName,
    objectName,
  };
}

async function signObjectURL({
  bucketName,
  objectName,
  method,
  ttlSec,
}: {
  bucketName: string;
  objectName: string;
  method: "GET" | "PUT" | "DELETE" | "HEAD";
  ttlSec: number;
}): Promise<string> {
  const request = {
    bucket_name: bucketName,
    object_name: objectName,
    method,
    expires_at: new Date(Date.now() + ttlSec * 1000).toISOString(),
  };
  const response = await fetch(
    `${REPLIT_SIDECAR_ENDPOINT}/object-storage/signed-object-url`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(30_000),
    }
  );
  if (!response.ok) {
    throw new Error(
      `Failed to sign object URL, errorcode: ${response.status}, ` +
        `make sure you're running on Replit`
    );
  }

  const { signed_url: signedURL } = await response.json() as { signed_url: string };
  return signedURL;
}
