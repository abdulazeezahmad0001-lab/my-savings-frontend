// src/dashboard/panels/plans/ReceiptModal.tsx
import { useRef } from 'react';
import html2canvas from 'html2canvas';
import jsPDF from 'jspdf';

interface ReceiptProps {
  isOpen: boolean;
  onClose: () => void;
  data: {
    id: string;
    title: string;
    amount: number;
    date: string;
    type: 'in' | 'out';
    status: string;
  } | null;
}

export default function ReceiptModal({ isOpen, onClose, data }: ReceiptProps) {
  const receiptRef = useRef<HTMLDivElement>(null);

  if (!isOpen || !data) return null;

  const handleDownload = async () => {
    if (!receiptRef.current) return;
    const canvas = await html2canvas(receiptRef.current, { scale: 2 });
    const imgData = canvas.toDataURL('image/png');
    
    const pdf = new jsPDF('p', 'mm', 'a5');
    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
    
    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
    pdf.save(`TAKE_A_STEP_Receipt_${data.id}.pdf`);
  };

  return (
    <div className="db-overlay" onClick={onClose}>
      <div 
        className="db-panel" 
        style={{ maxWidth: '400px', height: 'auto', margin: 'auto', borderRadius: '24px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="db-panel-head">
          <h2>Receipt</h2>
          <button type="button" className="db-back" onClick={onClose} style={{ marginLeft: 'auto' }}>×</button>
        </header>

        <div className="db-panel-body" style={{ background: '#f8faf8', padding: '20px' }}>
          {/* The Printable Area */}
          <div ref={receiptRef} className="pn-card" style={{ padding: '24px', background: '#fff' }}>
            
            <div style={{ textAlign: 'center', marginBottom: '24px' }}>
              <img src="/logo.jpg" alt="Logo" style={{ width: '48px', height: '48px', borderRadius: '12px', margin: '0 auto 8px', display: 'block', objectFit: 'cover' }} />
              <h4 style={{ margin: 0, color: 'var(--green)', fontWeight: 800 }}>TAKE A STEP</h4>
              <p style={{ margin: '4px 0 0', fontSize: '10px', color: 'var(--muted)' }}>Student & Low-Income Earner Savings</p>
            </div>

            <div style={{ textAlign: 'center', marginBottom: '24px' }}>
              <p style={{ margin: '0 0 4px', fontSize: '14px', color: 'var(--muted)' }}>{data.title}</p>
              <h2 style={{ margin: 0, fontSize: '30px', fontWeight: 800, color: data.type === 'in' ? '#167449' : 'var(--ink)' }}>
                {data.type === 'in' ? '+' : '-'}₦{data.amount.toLocaleString()}
              </h2>
              <span style={{ display: 'inline-block', marginTop: '8px', padding: '4px 12px', background: '#e8f5ed', color: '#167449', fontSize: '12px', fontWeight: 800, borderRadius: '99px' }}>
                {data.status}
              </span>
            </div>

            <div style={{ borderTop: '1px dashed var(--line)', paddingTop: '16px', display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Ref</span>
                <span style={{ fontWeight: 700 }}>{data.id}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Date</span>
                <span style={{ fontWeight: 700 }}>{data.date}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Type</span>
                <span style={{ fontWeight: 700, textTransform: 'capitalize' }}>{data.title}</span>
              </div>
            </div>
          </div>
        </div>

        <div style={{ padding: '16px', borderTop: '1px solid var(--line)' }}>
          <button type="button" onClick={handleDownload} className="pn-btn" style={{ margin: 0 }}>
            Download PDF
          </button>
        </div>
      </div>
    </div>
  );
}