import { splitBidiTokens } from "../landing-utils";

interface BidiTextProps {
  text: string;
}

export function BidiText({ text }: BidiTextProps) {
  const isProd = import.meta.env.PROD;
  const segments = splitBidiTokens(text);

  return (
    <>
      {segments.map((seg, index) => {
        if (seg.isPlaceholder) {
          if (isProd) return null;
          return (
            <bdi
              key={index}
              dir="ltr"
              lang="en"
              style={{ unicodeBidi: "isolate", direction: "ltr" }}
              className="inline-block font-medium"
            >
              {seg.text}
            </bdi>
          );
        }
        return <span key={index}>{seg.text}</span>;
      })}
    </>
  );
}
