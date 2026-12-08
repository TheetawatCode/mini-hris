/**
 * Leave attachments: the type is decided by the file's first bytes (magic numbers), never by the
 * file name or the MIME type the browser sent. Only PDF, PNG and JPEG are accepted.
 */
export type SniffedType = { mime: "application/pdf" | "image/png" | "image/jpeg"; extension: "pdf" | "png" | "jpg" };

const SIGNATURES: { magic: readonly number[]; type: SniffedType }[] = [
  { magic: [0x25, 0x50, 0x44, 0x46, 0x2d], type: { mime: "application/pdf", extension: "pdf" } }, // %PDF-
  { magic: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], type: { mime: "image/png", extension: "png" } },
  { magic: [0xff, 0xd8, 0xff], type: { mime: "image/jpeg", extension: "jpg" } },
];

export function sniffFileType(bytes: Uint8Array): SniffedType | null {
  const match = SIGNATURES.find(({ magic }) => magic.every((byte, i) => bytes[i] === byte));
  return match ? match.type : null;
}

export const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
