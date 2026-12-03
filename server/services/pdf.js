import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import { readFile } from "node:fs/promises";
import { query } from "../db/index.js";
const regular = await readFile(
  new URL("../fonts/DejaVuSans.ttf", import.meta.url),
);
const bold = await readFile(
  new URL("../fonts/DejaVuSans-Bold.ttf", import.meta.url),
);
const ink = rgb(0.08, 0.16, 0.18),
  green = rgb(0.04, 0.34, 0.3);
function lines(font, text, size, width) {
  const result = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? line + " " + word : word;
    if (font.widthOfTextAtSize(next, size) <= width) {
      line = next;
      continue;
    }
    if (line) result.push(line);
    line = "";
    for (const char of word) {
      if (line && font.widthOfTextAtSize(line + char, size) > width) {
        result.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line) result.push(line);
  return result;
}
function block(page, font, text, x, top, width, height, size, color = ink) {
  let rows = lines(font, text, size, width);
  while (rows.length * size * 1.22 > height && size > 2) {
    size -= 0.5;
    rows = lines(font, text, size, width);
  }
  for (const [i, line] of rows.entries())
    page.drawText(line, {
      x,
      y: top - size - i * size * 1.22,
      size,
      font,
      color,
    });
}
export async function asset(eventId, id) {
  const {
    rows: [a],
  } = await query("SELECT bytes FROM assets WHERE event_id=$1 AND id=$2", [
    eventId,
    id,
  ]);
  if (!a) throw Error("Template artwork missing");
  return a.bytes;
}
export async function renderPass(event, registration, badge = false) {
  const c = event.config,
    d = registration.details;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const [normal, heavy, qr] = await Promise.all([
    doc.embedFont(regular, { subset: true }),
    doc.embedFont(bold, { subset: true }),
    QRCode.toBuffer(registration.qr, { width: 400, margin: 4 }).then((b) =>
      doc.embedPng(b),
    ),
  ]);
  const name = d.first + " " + d.last;

  // Load header and footer images if they exist
  const loadBranding = async (id) => {
    if (!id) return null;
    try {
      const bytes = await asset(event.id, id);
      const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
      const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
      if (isPng) return doc.embedPng(bytes);
      if (isJpeg) return doc.embedJpg(bytes);
      return null;
    } catch {
      return null;
    }
  };

  const [headerImg, footerImg] = await Promise.all([
    loadBranding(c.header),
    loadBranding(c.footer),
  ]);

  if (badge) {
    const w = c.badge.w * 72,
      h = c.badge.h * 72,
      page = doc.addPage([w, h]);

    // Draw header image if present (fit to width, maintain aspect ratio)
    if (headerImg) {
      const headerHeight = (headerImg.height / headerImg.width) * w;
      const maxHeaderHeight = h * 0.25;
      const drawHeight = Math.min(headerHeight, maxHeaderHeight);
      page.drawImage(headerImg, {
        x: 0,
        y: h - drawHeight,
        width: w,
        height: drawHeight,
      });
    }

    const side = Math.min(w * 0.38, h * 0.8);
    let y = headerImg ? h * 0.86 : h * 0.86;
    if (headerImg) y -= (h * 0.25); // Adjust for header space

    for (const [text, font, fraction, size] of [
      [name, heavy, 0.32, 24],
      [d.company, normal, 0.25, 15],
      [d.job, normal, 0.23, 13],
    ]) {
      block(page, font, text, 10, y, w - side - 18, h * fraction, size);
      y -= h * fraction;
    }
    page.drawImage(qr, {
      x: w - side - 4,
      y: (h - side) / 2,
      width: side,
      height: side,
    });

    // Draw footer image if present (fit to width, maintain aspect ratio)
    if (footerImg) {
      const footerHeight = (footerImg.height / footerImg.width) * w;
      const maxFooterHeight = h * 0.2;
      const drawHeight = Math.min(footerHeight, maxFooterHeight);
      page.drawImage(footerImg, {
        x: 0,
        y: 0,
        width: w,
        height: drawHeight,
      });
    }
  } else {
    const w = 841.89,
      h = 595.28,
      page = doc.addPage([w, h]);

    // Draw header image if present (fit to width, maintain aspect ratio)
    let headerHeight = 0;
    if (headerImg) {
      headerHeight = (headerImg.height / headerImg.width) * w;
      const maxHeaderHeight = h * 0.2;
      headerHeight = Math.min(headerHeight, maxHeaderHeight);
      page.drawImage(headerImg, {
        x: 0,
        y: h - headerHeight,
        width: w,
        height: headerHeight,
      });
    }

    if (c.art) {
      const [bg] = await doc.embedPdf(await asset(event.id, c.art), [0]);
      page.drawPage(bg, { width: w, height: h });
    } else {
      const top = headerImg ? h - headerHeight - 104 : h - 104;
      page.drawRectangle({
        x: 0,
        y: top,
        width: w,
        height: 104,
        color: green,
      });
      block(page, heavy, c.name, 44, top + 86, w - 88, 46, 30, rgb(1, 1, 1));
      block(
        page,
        normal,
        c.dates + "   |   " + c.venue,
        45,
        top + 38,
        w - 90,
        30,
        13,
        rgb(1, 1, 1),
      );
      page.drawLine({
        start: { x: 421, y: 40 },
        end: { x: 421, y: 460 },
        color: rgb(0.76, 0.81, 0.8),
        thickness: 1,
      });
      block(page, heavy, "Entry information", 450, 450, 345, 36, 18);
      block(page, normal, c.terms, 450, 404, 344, 360, 11);
    }
    const x = (w * c.layout.x) / 100,
      top = h * (1 - c.layout.y / 100),
      width = Math.min(w * 0.38, w - x - 10);
    block(page, heavy, name, x, top, width, 54, 24);
    block(page, normal, d.company, x, top - 57, width, 42, 16);
    block(page, normal, d.job, x, top - 101, width, 42, 15);
    page.drawImage(qr, {
      x: (w * c.layout.qrX) / 100,
      y: h * (1 - c.layout.qrY / 100) - 108,
      width: 108,
      height: 108,
    });
    for (const id of c.maps) {
      const map = await PDFDocument.load(await asset(event.id, id));
      for (const p of await doc.copyPages(map, map.getPageIndices()))
        doc.addPage(p);
    }

    // Draw footer image if present (fit to width, maintain aspect ratio)
    if (footerImg) {
      const footerHeight = (footerImg.height / footerImg.width) * w;
      const maxFooterHeight = h * 0.15;
      const drawHeight = Math.min(footerHeight, maxFooterHeight);
      page.drawImage(footerImg, {
        x: 0,
        y: 0,
        width: w,
        height: drawHeight,
      });
    }
  }
  return Buffer.from(await doc.save());
}
