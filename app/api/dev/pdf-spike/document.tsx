// Temporary (docs/BACKLOG.md M5): checks Thai text in @react-pdf/renderer before the payslip is built.
import { join } from "node:path";
import { Document, Font, Page, renderToBuffer, StyleSheet, Text } from "@react-pdf/renderer";

// Read from the repository, never from a font CDN. next.config.ts adds the files to the function.
const fontFile = (weight: string) => join(process.cwd(), "assets/fonts", `IBMPlexSansThai-${weight}.woff`);

Font.register({
  family: "IBM Plex Sans Thai",
  fonts: [
    { src: fontFile("Regular"), fontWeight: 400 },
    { src: fontFile("SemiBold"), fontWeight: 600 },
  ],
});
// The default hyphenation is English and would split Thai words.
Font.registerHyphenationCallback((word) => [word]);

const styles = StyleSheet.create({
  page: { padding: 48, fontFamily: "IBM Plex Sans Thai", fontSize: 14, lineHeight: 1.7 },
  heading: { fontWeight: 600, fontSize: 18, marginBottom: 12 },
  large: { fontSize: 32, lineHeight: 1.7, marginBottom: 12 },
});

const SAMPLE = "ทดสอบวรรณยุกต์ ปี่ ผู้ ที่ นี้ ก๊วย";
const AMOUNT = "฿ 32,450.00";

export function renderSpikePdf(): Promise<Buffer> {
  return renderToBuffer(
    <Document title="PDF spike" language="th">
      <Page size="A4" style={styles.page}>
        <Text style={styles.heading}>{SAMPLE}</Text>
        <Text style={styles.large}>{SAMPLE}</Text>
        <Text>{SAMPLE}</Text>
        <Text style={styles.heading}>{AMOUNT}</Text>
        <Text>{AMOUNT}</Text>
      </Page>
    </Document>,
  );
}
