import { CERT_CSS, CertificateArt, certificateHtml } from './certificate-render.util';

/**
 * The certificate as a PDF (A4 landscape, one page). It is drawn off screen at a fixed width, photographed with html2canvas
 * and placed on the page with jsPDF, so the file looks like the preview. Both libraries load on first use only.
 */
export async function certificatePdf(c: CertificateArt): Promise<Blob> {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);

  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:1000px;background:#fff';
  host.innerHTML = `<style>${CERT_CSS}.lm-cert{max-width:none!important;margin:0!important}</style>${certificateHtml(c)}`;
  document.body.appendChild(host);
  try {
    await Promise.all([...host.querySelectorAll('img')].map(img => img.complete ? null : new Promise(done => { img.onload = img.onerror = () => done(null); })));
    const art = host.querySelector<HTMLElement>('.lm-cert')!;
    const canvas = await html2canvas(art, { scale: 2, backgroundColor: '#fff', useCORS: true, logging: false });
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const w = pdf.internal.pageSize.getWidth();
    const h = pdf.internal.pageSize.getHeight();
    const ratio = canvas.width / canvas.height;
    const [iw, ih] = ratio > w / h ? [w, w / ratio] : [h * ratio, h];
    pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', (w - iw) / 2, (h - ih) / 2, iw, ih);
    return pdf.output('blob');
  } finally {
    host.remove();
  }
}
