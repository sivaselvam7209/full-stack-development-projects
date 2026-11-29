/**
 * Direct canvas renderer for the E-Ticket PDF.
 *
 * This deliberately does NOT use html2canvas. html2canvas re-implements CSS
 * layout itself and ignores flex `align-items`, inline `vertical-align` and
 * (in practice) even absolutely-positioned icon offsets, which is why every
 * DOM-snapshot attempt shipped with icons drifting off their headings. Here
 * the ticket is drawn straight onto a 2D canvas: every x/y is arithmetic, so
 * icon and wording are centred on the same line by construction, and the
 * browser's own canvas text engine handles Arabic shaping and bidi natively.
 *
 * The produced canvas is handed to jsPDF exactly like the old capture was.
 */

const W = 540;                 // ticket width in CSS px (matches the modal)
const PAD = 20;                // outer padding
const GAP = 12;                // gap between panels / columns
const PANEL_PAD = 12;
const PANEL_R = 12;
const LINE_H = 15;             // body row line height (11px font)
const ROW_GAP = 4;             // vertical gap between body rows
const RUN_GAP = 4;             // horizontal gap between label run and value run

const BLUE      = "#1565C0";
const WHITE     = "#ffffff";
const LABEL_COL = "rgba(255,255,255,0.8)";
const FAINT     = "rgba(255,255,255,0.7)";
const PANEL_BG  = "rgba(255,255,255,0.12)";
const TILE_BG   = "rgba(255,255,255,0.2)";
const DIVIDER   = "rgba(255,255,255,0.25)";

const FONT = '"Poppins","Inter",system-ui,sans-serif';
const f = (weight, size) => `${weight} ${size}px ${FONT}`;

// ── Icons — inner markup copied verbatim from lucide-react's icon defs, so the
//    PDF icons are pixel-identical to the ones on screen. Rendered to <img> via
//    an SVG data URL (same-origin, so the canvas never taints).
const ICON_MARKUP = {
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
  ship: '<path d="M12 10.189V14"/><path d="M12 2v3"/><path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6"/><path d="M19.38 20A11.6 11.6 0 0 0 21 14l-8.188-3.639a2 2 0 0 0-1.624 0L3 14a11.6 11.6 0 0 0 2.81 7.76"/><path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1s1.2 1 2.5 1c2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1"/>',
  user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  calendar: '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
  home: '<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  qr: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
  pin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
};

const loadIcon = (markup, color) =>
  new Promise((resolve) => {
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" ` +
      `stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${markup}</svg>`;
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });

const loadRemoteImage = (url) =>
  new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = "anonymous";     // QR comes from the API origin
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

// Rounded-rect path (avoids relying on ctx.roundRect availability).
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ── Row layout: "Label:" (muted) + value (bold), centred and word-wrapped.
// Each run is a whole substring drawn with ONE fillText call, so the browser's
// bidi engine keeps Arabic labels and Latin values ordered/shaped correctly
// inside a run; visual run order is flipped for RTL when drawing.
function layoutRow(ctx, label, value, maxW, labelStyle, valueStyle) {
  const mk = (text, s) => {
    ctx.font = s.font;
    return { text, font: s.font, color: s.color, w: ctx.measureText(text).width };
  };
  const lines = [];
  const words = String(value ?? "").split(/\s+/).filter(Boolean);

  let runs = label ? [mk(label, labelStyle)] : [];
  let base = runs.length ? runs[0].w + RUN_GAP : 0;
  let chunk = [];

  const chunkW = () => (chunk.length ? mk(chunk.join(" "), valueStyle).w : 0);
  const flush = () => {
    if (chunk.length) runs.push(mk(chunk.join(" "), valueStyle));
    if (runs.length) lines.push(runs);
    runs = []; base = 0; chunk = [];
  };

  for (const word of words) {
    const hadChunk = chunk.length > 0;
    chunk.push(word);
    if (base + chunkW() > maxW && (hadChunk || runs.length)) {
      chunk.pop();
      flush();
      chunk = [word];
    }
  }
  flush();
  return lines;
}

function drawRunLine(ctx, runs, cx, cy, isAr) {
  const totalW = runs.reduce((s, r) => s + r.w, 0) + RUN_GAP * (runs.length - 1);
  const visual = isAr ? [...runs].reverse() : runs;
  let x = cx - totalW / 2;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const r of visual) {
    ctx.font = r.font;
    ctx.fillStyle = r.color;
    ctx.fillText(r.text, x, cy);
    x += r.w + RUN_GAP;
  }
}

const rowStyles = {
  label: { font: f(500, 11), color: LABEL_COL },
  value: { font: f(600, 11), color: WHITE },
};

// Pre-computes the wrapped lines for a panel's rows so the panel height is
// known before its background is painted.
function layoutPanelRows(ctx, rows, contentW) {
  const laid = rows.map((row) => layoutRow(ctx, row.label, row.value, contentW, rowStyles.label, rowStyles.value));
  let h = PANEL_PAD * 2;
  laid.forEach((lines, i) => { h += lines.length * LINE_H + (i > 0 ? ROW_GAP : 0); });
  return { laid, height: h };
}

function drawPanel(ctx, x, y, w, height, laidRows, isAr) {
  ctx.fillStyle = PANEL_BG;
  rr(ctx, x, y, w, height, PANEL_R);
  ctx.fill();
  let cy = y + PANEL_PAD + LINE_H / 2;
  laidRows.forEach((lines, i) => {
    if (i > 0) cy += ROW_GAP;
    for (const runs of lines) {
      drawRunLine(ctx, runs, x + w / 2, cy, isAr);
      cy += LINE_H;
    }
  });
}

const HEADING_H = 16, HEADING_MB = 6, HEADING_ICON = 13;

function drawHeading(ctx, icon, text, x, y, colW, isAr) {
  const cy = y + HEADING_H / 2;
  ctx.font = f(700, 12);
  ctx.fillStyle = WHITE;
  ctx.textBaseline = "middle";
  if (isAr) {
    const right = x + colW;
    if (icon) ctx.drawImage(icon, right - HEADING_ICON, cy - HEADING_ICON / 2, HEADING_ICON, HEADING_ICON);
    ctx.textAlign = "right";
    ctx.fillText(text, right - HEADING_ICON - 6, cy);
  } else {
    if (icon) ctx.drawImage(icon, x, cy - HEADING_ICON / 2, HEADING_ICON, HEADING_ICON);
    ctx.textAlign = "left";
    ctx.fillText(text, x + HEADING_ICON + 6, cy);
  }
}

const ellipsize = (ctx, text, maxW) => {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(s + "…").width > maxW) s = s.slice(0, -1);
  return s + "…";
};

// ── Passenger table — full width, one row per passenger ──────────────────────
// Logical column order: # | Name | Age | Passport | Seat, as fractions of the
// table's inner width. Exported so the on-screen ticket uses the same widths.
export const PASSENGER_TABLE_COLS = [0.08, 0.36, 0.12, 0.26, 0.18];
const NAME_COL = 1;
const SEAT_COL = 4;
const TABLE_HEAD_H = 20;
const TABLE_ROW_H = 24;
const TABLE_ROW_GAP = 4;
const CELL_PAD = 6;
const ROW_BG = "rgba(255,255,255,0.08)";

const passengerTableHeight = (rowCount) =>
  PANEL_PAD * 2 + TABLE_HEAD_H + rowCount * (TABLE_ROW_GAP + TABLE_ROW_H);

function drawPassengerTable(ctx, x, y, w, table, isAr) {
  ctx.fillStyle = PANEL_BG;
  rr(ctx, x, y, w, passengerTableHeight(table.rows.length), PANEL_R);
  ctx.fill();

  const innerX = x + PANEL_PAD;
  const innerW = w - PANEL_PAD * 2;
  const widths = PASSENGER_TABLE_COLS.map((frac) => frac * innerW);
  // Left edge of logical column i — mirrored for RTL so the serial number sits on the right.
  const colX = (i) => {
    const before = widths.slice(0, i).reduce((s, v) => s + v, 0);
    return isAr ? innerX + innerW - before - widths[i] : innerX + before;
  };

  const drawCell = (text, i, cy, font, color) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textBaseline = "middle";
    const label = ellipsize(ctx, String(text ?? "—"), widths[i] - CELL_PAD * 2);
    if (i === NAME_COL) {
      ctx.textAlign = isAr ? "right" : "left";
      ctx.fillText(label, isAr ? colX(i) + widths[i] - CELL_PAD : colX(i) + CELL_PAD, cy);
    } else {
      ctx.textAlign = "center";
      ctx.fillText(label, colX(i) + widths[i] / 2, cy);
    }
  };

  // Header row + divider
  const headY = y + PANEL_PAD + TABLE_HEAD_H / 2 - 2;
  table.columns.forEach((label, i) => drawCell(label, i, headY, f(600, 10), LABEL_COL));
  const divY = y + PANEL_PAD + TABLE_HEAD_H - 0.5;
  ctx.strokeStyle = DIVIDER;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(innerX, divY);
  ctx.lineTo(innerX + innerW, divY);
  ctx.stroke();

  // Body rows — zebra striped, seat drawn as a pill so it stands out.
  let ry = y + PANEL_PAD + TABLE_HEAD_H;
  table.rows.forEach((row, r) => {
    ry += TABLE_ROW_GAP;
    if (r % 2 === 0) {
      ctx.fillStyle = ROW_BG;
      rr(ctx, innerX, ry, innerW, TABLE_ROW_H, 6);
      ctx.fill();
    }
    const mid = ry + TABLE_ROW_H / 2;
    row.forEach((cell, i) => {
      if (i !== SEAT_COL) {
        drawCell(cell, i, mid, f(i === NAME_COL ? 600 : 500, 11), WHITE);
        return;
      }
      ctx.font = f(700, 10);
      const text = String(cell);
      const pillW = ctx.measureText(text).width + 16;
      const pillH = 16;
      const cx = colX(i) + widths[i] / 2;
      ctx.fillStyle = TILE_BG;
      rr(ctx, cx - pillW / 2, mid - pillH / 2, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.fillStyle = WHITE;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, cx, mid);
    });
    ry += TABLE_ROW_H;
  });
}

/**
 * data — final display strings assembled by ETicket.jsx (labels pre-translated):
 * { isAr, title, idLines:[{label,value}], cruise:{heading,rows}, cabin:{heading,rows},
 *   passenger:{heading, columns:[#,name,age,passport,seat], rows:[[...5 cells], ...]},
 *   dates:{heading,rows,portsLabel,ports}, qr:{heading,imageUrl,caption,ref} }
 *
 * Layout: header · Cruise | Cabin · full-width Passenger table · Dates & Ports | QR
 */
export async function drawTicketCanvas(data, scale = 2) {
  const isAr = !!data.isAr;

  // Fonts + images ready before anything is measured or drawn.
  try { await document.fonts.ready; } catch { /* older browsers */ }
  const [icoTicket, icoShip, icoUser, icoCal, icoHome, icoQr, icoPin, qrImg] = await Promise.all([
    loadIcon(ICON_MARKUP.ticket, "white"),
    loadIcon(ICON_MARKUP.ship, "white"),
    loadIcon(ICON_MARKUP.user, "white"),
    loadIcon(ICON_MARKUP.calendar, "white"),
    loadIcon(ICON_MARKUP.home, "white"),
    loadIcon(ICON_MARKUP.qr, "white"),
    loadIcon(ICON_MARKUP.pin, "rgba(255,255,255,0.7)"),
    loadRemoteImage(data.qr.imageUrl),
  ]);

  // A scratch context for measuring before the real canvas exists.
  const scratch = document.createElement("canvas").getContext("2d");
  scratch.direction = isAr ? "rtl" : "ltr";

  const colW = (W - PAD * 2 - GAP) / 2;
  const contentW = colW - PANEL_PAD * 2;

  // ── Measure every section ─────────────────────────────────────────────
  const cruiseL = layoutPanelRows(scratch, data.cruise.rows, contentW);
  const cabinL  = layoutPanelRows(scratch, data.cabin.rows, contentW);
  const datesL  = layoutPanelRows(scratch, data.dates.rows, contentW);

  // Ports block extends the dates panel.
  const ports = data.dates.ports || [];
  const portRows = Math.ceil(ports.length / 2);
  const portsExtra = ports.length ? (8 + LINE_H + 6 + portRows * 14) : 0;
  const datesPanelH = datesL.height + portsExtra;

  const sectionH = (panelH) => HEADING_H + HEADING_MB + panelH;

  // Row 1: Cruise | Cabin — both panels stretched to the taller one.
  const row1PanelH = Math.max(cruiseL.height, cabinL.height);
  const row1H = sectionH(row1PanelH);

  // Full-width passenger table.
  const fullW = W - PAD * 2;
  const passengerH = sectionH(passengerTableHeight(data.passenger.rows.length));

  // Row 2: Dates & Ports | QR — both panels stretched to the taller one.
  const QR_BOX = 144, QR_IMG = 120;
  const qrMin = PANEL_PAD * 2 + QR_BOX + 8 + 12 + 4 + 12;
  const row2PanelH = Math.max(datesPanelH, qrMin);
  const row2H = sectionH(row2PanelH);

  const headerH = 32;            // icon tile height; the title centres against it
  const idLineH = 18;
  const headerBlock = headerH + 8 + data.idLines.length * idLineH + 12 + 1 + 12;

  const totalH = Math.ceil(PAD + headerBlock + row1H + GAP + passengerH + GAP + row2H + PAD);

  // ── Real canvas ───────────────────────────────────────────────────────
  const canvas = document.createElement("canvas");
  canvas.width = W * scale;
  canvas.height = totalH * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.direction = isAr ? "rtl" : "ltr";
  ctx.fillStyle = BLUE;
  ctx.fillRect(0, 0, W, totalH);

  let y = PAD;

  // Header: rounded tile + title, centred on the same 32px band.
  const tileX = isAr ? W - PAD - 32 : PAD;
  ctx.fillStyle = TILE_BG;
  rr(ctx, tileX, y, 32, 32, 8);
  ctx.fill();
  if (icoTicket) ctx.drawImage(icoTicket, tileX + 6, y + 6, 20, 20);
  ctx.font = f(700, 22);
  ctx.fillStyle = WHITE;
  ctx.textBaseline = "middle";
  ctx.textAlign = isAr ? "right" : "left";
  ctx.fillText(data.title, isAr ? tileX - 8 : tileX + 32 + 8, y + 16);
  y += headerH + 8;

  // Booking / Ticket ID lines, centred.
  for (const line of data.idLines) {
    const runs = [
      { text: line.label + ":", font: f(500, 13), color: "rgba(255,255,255,0.9)" },
      { text: String(line.value), font: f(700, 13), color: WHITE },
    ].map((r) => { ctx.font = r.font; return { ...r, w: ctx.measureText(r.text).width }; });
    drawRunLine(ctx, runs, W / 2, y + idLineH / 2, isAr);
    y += idLineH;
  }

  // Divider
  y += 12;
  ctx.strokeStyle = DIVIDER;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(PAD, y + 0.5);
  ctx.lineTo(W - PAD, y + 0.5);
  ctx.stroke();
  y += 1 + 12;

  const leftX = isAr ? PAD + colW + GAP : PAD;
  const rightX = isAr ? PAD : PAD + colW + GAP;

  // Row 1: Cruise | Cabin
  drawHeading(ctx, icoShip, data.cruise.heading, leftX, y, colW, isAr);
  drawPanel(ctx, leftX, y + HEADING_H + HEADING_MB, colW, row1PanelH, cruiseL.laid, isAr);
  drawHeading(ctx, icoHome, data.cabin.heading, rightX, y, colW, isAr);
  drawPanel(ctx, rightX, y + HEADING_H + HEADING_MB, colW, row1PanelH, cabinL.laid, isAr);
  y += row1H + GAP;

  // Passengers — full width
  drawHeading(ctx, icoUser, data.passenger.heading, PAD, y, fullW, isAr);
  drawPassengerTable(ctx, PAD, y + HEADING_H + HEADING_MB, fullW, data.passenger, isAr);
  y += passengerH + GAP;

  // Row 2 left: Travel Dates & Ports
  drawHeading(ctx, icoCal, data.dates.heading, leftX, y, colW, isAr);
  const datesPanelY = y + HEADING_H + HEADING_MB;
  drawPanel(ctx, leftX, datesPanelY, colW, row2PanelH, datesL.laid, isAr);

  if (ports.length) {
    // "Ports Covered:" centred, then a two-column pin list.
    let py = datesPanelY + datesL.height - PANEL_PAD + 8 + LINE_H / 2;
    ctx.font = f(600, 11);
    ctx.fillStyle = LABEL_COL;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(data.dates.portsLabel, leftX + colW / 2, py);
    py += LINE_H / 2 + 6;

    const gridW = colW - PANEL_PAD * 2;
    const colHalf = (gridW - 12) / 2;
    ports.forEach((p, i) => {
      const col = i % 2, rowIdx = Math.floor(i / 2);
      const ey = py + rowIdx * 14 + 7;           // entry centre line
      const startX = isAr
        ? leftX + colW - PANEL_PAD - col * (colHalf + 12)   // logical start = right edge
        : leftX + PANEL_PAD + col * (colHalf + 12);
      if (icoPin) {
        const pinX = isAr ? startX - 9 : startX;
        ctx.drawImage(icoPin, pinX, ey - 4.5, 9, 9);
      }
      ctx.font = f(500, 10);
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.textAlign = isAr ? "right" : "left";
      ctx.textBaseline = "middle";
      const label = ellipsize(ctx, String(p), colHalf - 13);
      ctx.fillText(label, isAr ? startX - 13 : startX + 13, ey);
    });
  }

  // Row 2 right: QR panel (same height as the dates panel)
  drawHeading(ctx, icoQr, data.qr.heading, rightX, y, colW, isAr);
  const qrPanelY = y + HEADING_H + HEADING_MB;
  ctx.fillStyle = PANEL_BG;
  rr(ctx, rightX, qrPanelY, colW, row2PanelH, PANEL_R);
  ctx.fill();

  // QR block vertically centred inside its panel.
  const qrBlockH = QR_BOX + 8 + 12 + 4 + 12;
  let qy = qrPanelY + Math.max(PANEL_PAD, (row2PanelH - qrBlockH) / 2);
  const boxX = rightX + (colW - QR_BOX) / 2;
  ctx.fillStyle = WHITE;
  rr(ctx, boxX, qy, QR_BOX, QR_BOX, 10);
  ctx.fill();
  if (qrImg) ctx.drawImage(qrImg, boxX + (QR_BOX - QR_IMG) / 2, qy + (QR_BOX - QR_IMG) / 2, QR_IMG, QR_IMG);
  qy += QR_BOX + 8;
  ctx.font = `italic 500 10px ${FONT}`;
  ctx.fillStyle = FAINT;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(data.qr.caption, rightX + colW / 2, qy + 6);
  qy += 12 + 4;
  ctx.font = "700 10px ui-monospace,Menlo,Consolas,monospace";
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillText(String(data.qr.ref || ""), rightX + colW / 2, qy + 6);

  return canvas;
}
