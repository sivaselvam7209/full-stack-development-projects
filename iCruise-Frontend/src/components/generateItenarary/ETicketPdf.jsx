import { useState, useEffect, useRef } from "react";
import jsPDF from "jspdf";
import { drawTicketCanvas } from "./eticketCanvas";

const BASE = import.meta.env.VITE_API_BASE_URL || "";
const TICKET_BG = "#1565C0";
// The exported ticket is a plain square card: no rounded corners, so there are
// no transparent corner pixels needing a contrasting fill, and every part of
// the page — edges included — stays the ticket's own blue.
const TICKET_BG_RGB = [21, 101, 192]; // #1565C0, for jsPDF's numeric setFillColor

// pdfDataRef: ref holding the ticket's final display strings (see eticketCanvas.js)
// — the PDF is drawn from data, never captured from the DOM. ticketContentRef is
// only used by Print, which the real browser renders correctly.
export function useEticketPdf({ ticketContentRef, bookingRef, pdfDataRef }) {
  const [downloading, setDownloading] = useState(false);
  const [sharing,     setSharing]     = useState(false);
  // false → Share button shows "Preparing…" and is disabled
  // true  → Share button is active; pre-generated PDF is in prePdfBlobRef
  const [shareReady,  setShareReady]  = useState(false);

  // Synchronous guard — set BEFORE any await so even a fast double-click
  // fires only one share flow (React state batching can't protect this).
  const sharingGuardRef = useRef(false);

  const preUploadedUrlRef = useRef(null);

  // Pre-generated PDF — ready before the user clicks so navigator.share()
  // fires instantly within the browser's user-gesture timeout window.
  const prePdfBlobRef = useRef(null);

  // The ticket is DRAWN from data (eticketCanvas.js), not captured from the DOM.
  // Every html2canvas-based capture shipped with some geometry html2canvas got
  // wrong — flex centring, vertical-align, even absolute offsets — because it
  // re-implements CSS layout itself. Direct drawing leaves it nothing to
  // reinterpret: each coordinate is computed, so the output is deterministic.
  const captureTicketCanvas = async (scale = 2) => {
    const data = pdfDataRef?.current;
    if (!data) return null;
    return drawTicketCanvas(data, scale);
  };

  // scale must match the scale used in captureTicketCanvas (default 2).
  // JPEG at 0.90 quality instead of PNG: reduces PDF from ~10 MB → ~1-2 MB.
  // WhatsApp mobile rejects files >5 MB via Web Share API on many devices.
  //
  // JPEG has no alpha channel, so any pixel html2canvas left transparent needs
  // an explicit pre-fill — the ticket's own blue, so nothing but blue can show
  // at the card's edges.
  const canvasToPdf = (canvas, scale = 2) => {
    const flat = document.createElement("canvas");
    flat.width  = canvas.width;
    flat.height = canvas.height;
    const flatCtx = flat.getContext("2d");
    flatCtx.fillStyle = TICKET_BG;
    flatCtx.fillRect(0, 0, flat.width, flat.height);
    flatCtx.drawImage(canvas, 0, 0);

    const imgData = flat.toDataURL("image/jpeg", 0.90);
    const pdfW = canvas.width  / scale;
    const pdfH = canvas.height / scale;
    // Orientation MUST match the canvas aspect: jsPDF force-swaps a
    // landscape-shaped format given orientation:"portrait" (540×530 became a
    // 530×540 page), leaving a page strip the image never covered — the white
    // band along the bottom whenever the ticket came out wider than tall.
    const pdf  = new jsPDF({ orientation: pdfW > pdfH ? "landscape" : "portrait", unit: "px", format: [pdfW, pdfH] });
    // Paint the sheet blue before placing the image: jsPDF's page defaults to
    // white, so any sub-pixel rounding between the canvas size and the page
    // size would otherwise show as a white hairline along an edge.
    pdf.setFillColor(...TICKET_BG_RGB);
    pdf.rect(0, 0, pdfW, pdfH, "F");
    pdf.addImage(imgData, "JPEG", 0, 0, pdfW, pdfH);
    return pdf;
  };

  const uploadGeneratedPdf = async (pdfBlob) => {
    try {
      const formData = new FormData();
      formData.append("file", pdfBlob, `ETicket-${bookingRef}.pdf`);
      const res = await fetch(`${BASE}/etickets/upload-pdf/${bookingRef}`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      if (!res.ok) return null;
      const data = await res.json();
      return data.pdf_url || null;
    } catch {
      return null;
    }
  };

  // Pre-generation — captures the ticket once and builds the PDF that both
  // Download and Share reuse. Runs 1 s after mount so the QR image and
  // fonts have time to load before the canvas snapshot is taken.
  useEffect(() => {
    if (!bookingRef || bookingRef === "BK-2026-000123") return;
    preUploadedUrlRef.current = null;
    prePdfBlobRef.current     = null;
    setShareReady(false); // disable Share button while generating
    let active = true;

    (async () => {
      await new Promise(r => setTimeout(r, 1000));
      if (!active) return;

      const canvas = await captureTicketCanvas().catch(() => null);
      if (!active || !canvas) return;

      prePdfBlobRef.current = canvasToPdf(canvas).output("blob");
      setShareReady(true); // Share button active — PDF is cached and ready

      // Auto-save PDF to media/etickets/pdf/ on the server so the admin can
      // find every ticket's PDF in that folder without a manual download.
      if (!preUploadedUrlRef.current) {
        const url = await uploadGeneratedPdf(prePdfBlobRef.current).catch(() => null);
        if (active && url) preUploadedUrlRef.current = url;
      }
    })();

    return () => { active = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingRef]);

  const getServerPdfUrl = async () => {
    if (preUploadedUrlRef.current) return preUploadedUrlRef.current;
    if (prePdfBlobRef.current) {
      const url = await uploadGeneratedPdf(prePdfBlobRef.current);
      if (url) preUploadedUrlRef.current = url;
      return url;
    }
    const canvas = await captureTicketCanvas();
    if (!canvas) return null;
    const pdfBlob = canvasToPdf(canvas).output("blob");
    const url = await uploadGeneratedPdf(pdfBlob);
    if (url) preUploadedUrlRef.current = url;
    return url;
  };

  const handleDownload = async () => {
    setDownloading(true);
    try {
      // Always render fresh from the live DOM first. This used to be gated on
      // window.isSecureContext, which is false on a plain-http deployment — so
      // those users silently got the PREVIOUSLY UPLOADED server copy instead,
      // served from a stable per-ticket URL the browser happily caches. That
      // meant a stale PDF could keep coming back even after the ticket layout
      // had been fixed and redeployed. Canvas + blob URLs need no secure
      // context, so there's no reason to skip the fresh render.
      const canvas = await captureTicketCanvas().catch(() => null);
      if (canvas) {
        window.open(URL.createObjectURL(canvasToPdf(canvas).output("blob")), "_blank");
        return;
      }
      // Fallback only if the live capture failed — cache-busted so a redeploy
      // can never hand back an old render.
      const url = await getServerPdfUrl();
      if (url) window.open(`${window.location.origin}${url}?v=${Date.now()}`, "_blank");
    } catch (e) { console.error(e); }
    finally { setDownloading(false); }
  };

  const handleShare = async () => {
    if (sharingGuardRef.current) return;
    sharingGuardRef.current = true;
    setSharing(true);

    try {
      // Use cached PDF if ready; otherwise capture on demand
      let pdfBlob = prePdfBlobRef.current;
      if (!pdfBlob) {
        const canvas = await captureTicketCanvas().catch(() => null);
        if (!canvas) return;
        pdfBlob = canvasToPdf(canvas).output("blob");
        prePdfBlobRef.current = pdfBlob;
      }

      const pdfFile = new File([pdfBlob], `ETicket-${bookingRef}.pdf`, { type: "application/pdf" });

      if (typeof navigator.share === "function") {
        // Try native OS share dialog with the PDF file directly.
        // Skip canShare() — it returns false on some desktop browsers even
        // though share({ files }) succeeds (Chrome 89+ / Edge / Safari).
        try {
          await navigator.share({
            files: [pdfFile],
            title: `E-Ticket ${bookingRef}`,
            text: `iCruise Egypt E-Ticket – Booking ${bookingRef}`,
          });
          return; // native share dialog shown — done
        } catch (e) {
          if (e.name === "AbortError") return; // user dismissed — that's fine
          // Browser accepted the call but couldn't share files (e.g. Firefox).
          // Fall through to URL share.
        }

        // URL fallback: upload the PDF and share a link instead
        const serverPath =
          preUploadedUrlRef.current ||
          (await uploadGeneratedPdf(pdfBlob).catch(() => null));
        if (serverPath) {
          if (!preUploadedUrlRef.current) preUploadedUrlRef.current = serverPath;
          try {
            await navigator.share({
              url: `${window.location.origin}${serverPath}`,
              title: `E-Ticket ${bookingRef}`,
            });
            return;
          } catch (e) {
            if (e.name === "AbortError") return;
            window.open(`${window.location.origin}${serverPath}`, "_blank");
            return;
          }
        }
      }

      // Final fallback (no Web Share API): open PDF in a new tab
      window.open(URL.createObjectURL(pdfBlob), "_blank");

    } catch (e) {
      if (e.name !== "AbortError") console.error(e);
    } finally {
      sharingGuardRef.current = false;
      setSharing(false);
    }
  };

  const handlePrint = () => {
    const el = ticketContentRef.current;
    if (!el) return;
    const win = window.open("", "_blank");
    if (!win) return;

    // outerHTML (not innerHTML) so the ticket div brings its own inline styles —
    // background, padding and text direction — into the print document.
    win.document.write(`<!doctype html><html><head><meta charset="utf-8">
      <title>E-Ticket ${bookingRef}</title>
      <style>
        /* Chrome/Edge/Safari strip every background colour when printing unless
           this is set, which is what turned the ticket into plain black-on-white
           text. "exact" keeps the blue card and the translucent panels. */
        *,*::before,*::after{
          -webkit-print-color-adjust:exact !important;
          print-color-adjust:exact !important;
          box-sizing:border-box;
        }
        @page{ size:auto; margin:8mm; }
        html,body{
          margin:0; padding:0; background:${TICKET_BG};
          font-family:Poppins,Inter,system-ui,sans-serif;
        }
        /* Square card, no frame — the sheet is the ticket's own blue edge to edge. */
        .ticket-wrap{ width:540px; margin:0 auto; background:${TICKET_BG}; }
        /* Keep the card on one sheet rather than splitting mid-panel. */
        .ticket-wrap,.ticket-wrap *{ break-inside:avoid; page-break-inside:avoid; }
      </style>
      </head><body><div class="ticket-wrap">${el.outerHTML}</div></body></html>`);
    win.document.close();

    // The QR is a remote <img> — printing before it decodes yields a blank box,
    // so wait for the new document to finish loading first.
    const doPrint = () => { win.focus(); win.print(); };
    if (win.document.readyState === "complete") doPrint();
    else win.onload = doPrint;
  };

  return { downloading, sharing, shareReady, handleDownload, handleShare, handlePrint };
}
