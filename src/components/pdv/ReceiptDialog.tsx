import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Sale, PAYMENT_METHODS } from '@/types/pizzaria';
import { formatCurrency } from '@/lib/format';
import { RECEIPT_SCREEN_WIDTH, ReceiptText, buildReceiptDocument } from '@/lib/receipt-print';
import { Printer, Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';

interface ReceiptDialogProps {
  sale: Sale | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const COMPANY_NAME = 'Bella Pizza';
const COMPANY_CNPJ = '61.157.280/0001-30';

export function ReceiptDialog({ sale, open, onOpenChange }: ReceiptDialogProps) {
  const [showPreview, setShowPreview] = useState(false);
  const [previewHeight, setPreviewHeight] = useState(0);

  if (!sale) return null;

  const dateStr = new Date(sale.date).toLocaleDateString('pt-BR');
  const timeStr = new Date(sale.date).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  const getItemLabel = (item: Sale['items'][0]) => {
    let label = item.product.name;
    if (item.pizzaSize) label = `Pizza ${item.pizzaSize} ${label}`;
    return label;
  };

  /** Plain-text receipt, fixed width (see receipt-print.ts for why it is text). */
  const buildReceiptText = (): string => {
    const r = new ReceiptText();

    // Header - Company
    r.center(COMPANY_NAME.toUpperCase());
    r.center(`CNPJ: ${COMPANY_CNPJ}`);

    // Order info, framed so the order number stands out
    r.separator('=');
    r.center(`PEDIDO #${sale.code}`);
    r.center(sale.deliveryMode === 'entrega' ? 'ENTREGA' : 'RETIRADA');
    r.center(`${dateStr} - ${timeStr}`);
    r.separator('=');

    // Customer
    const custName = sale.deliveryMode === 'entrega'
      ? (sale.deliveryAddress?.name || sale.customerName)
      : sale.customerName;
    const custPhone = sale.deliveryMode === 'entrega'
      ? (sale.deliveryAddress?.phone || sale.customerContact)
      : sale.customerContact;

    if (custName || custPhone) {
      r.text('CLIENTE');
      if (custName) r.text(`Nome: ${custName}`, 2);
      if (custPhone) r.text(`Telefone: ${custPhone}`, 2);
      r.separator();
    }

    // Delivery address
    if (sale.deliveryMode === 'entrega' && sale.deliveryAddress) {
      const addr = sale.deliveryAddress;
      r.text('ENDERECO DE ENTREGA');
      let addrLine = addr.street;
      if (addr.number) addrLine += `, ${addr.number}`;
      if (addr.neighborhood) addrLine += ` - ${addr.neighborhood}`;
      r.text(addrLine, 2);
      if (addr.cep) r.text(`CEP: ${addr.cep}`, 2);
      if (addr.complement) r.text(addr.complement, 2);
      if (addr.reference) r.text(`Ref: ${addr.reference}`, 2);
      r.separator();
    }

    // Separate paid items from free/promotional items
    const paidItems = sale.items.filter(item => item.calculatedPrice > 0);
    const freeItems = sale.items.filter(item => item.calculatedPrice === 0);

    const renderItems = (items: typeof sale.items) => {
      items.forEach((item, idx) => {
        if (idx > 0) r.separator('- ');
        const totalItem = item.calculatedPrice * item.quantity;
        const priceLabel = item.calculatedPrice === 0 ? 'Gratis' : formatCurrency(totalItem);
        // Details are indented under the item name, after the "Nx " quantity
        r.columns(`${item.quantity}x ${getItemLabel(item)}`, priceLabel, 3);
        if (item.secondFlavor) r.text(`/ ${item.secondFlavor.name}`, 3);
        if (item.border) {
          const bPrice = item.borderFree ? 'Gratis' : formatCurrency(item.border.price);
          r.text(`Borda: ${item.border.name} (${bPrice})`, 3);
        }
        if (item.freeSoda) r.text(`+ ${item.freeSoda.name} Gratis`, 3);
        item.observations.forEach(obs => r.text(`* ${obs}`, 3));
      });
    };

    // Paid items section
    r.text('ITENS DO PEDIDO');
    r.columns('QTD ITEM', 'VALOR');
    r.separator('- ');
    renderItems(paidItems.length > 0 ? paidItems : sale.items);
    r.separator();

    // Free/promotional items section (only if there are both paid and free items)
    if (paidItems.length > 0 && freeItems.length > 0) {
      r.text('ITENS GRATIS');
      renderItems(freeItems);
      r.separator();
    }

    // Totals
    const subtotal = sale.total - (sale.deliveryFee || 0);
    r.columns('Itens do pedido', formatCurrency(subtotal));
    if (sale.deliveryFee && sale.deliveryFee > 0) {
      r.columns('Taxa de entrega', formatCurrency(sale.deliveryFee));
    }
    r.columns('TOTAL', formatCurrency(sale.total));
    r.separator();

    // Payment
    r.text('FORMA DE PAGAMENTO');
    sale.payments.forEach(p => {
      const label = PAYMENT_METHODS.find(m => m.method === p.method)?.label || p.method;
      r.columns(label, formatCurrency(p.amount));
    });
    if (sale.change > 0) r.columns('Troco', formatCurrency(sale.change));
    r.separator();

    // Observations
    if (sale.observations && sale.observations.length > 0) {
      r.text('OBSERVACOES');
      sale.observations.forEach(o => r.text(o));
      r.separator();
    }

    // Extra lines so the end of the receipt clears the tear bar
    r.blank().blank().blank();
    return r.toString();
  };

  const printReceipt = () => {
    const w = window.open('', '', 'width=500,height=600');
    if (!w) return;
    w.document.write(buildReceiptDocument(buildReceiptText()));
    w.document.close();
    w.focus();
    w.print();
    w.close();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-foreground">Imprimir nota do pedido #{sale.code}?</DialogTitle>
        </DialogHeader>

        <div className="flex gap-2">
          <Button onClick={printReceipt} className="flex-1 gap-2">
            <Printer className="w-4 h-4" /> Imprimir
          </Button>
          <Button
            variant="outline"
            size="icon"
            onClick={() => setShowPreview(!showPreview)}
            title={showPreview ? 'Ocultar' : 'Visualizar'}
          >
            {showPreview ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </Button>
        </div>

        {showPreview && (
          <div className="bg-white text-black border border-border rounded-lg p-4 max-h-[45vh] overflow-y-auto animate-fade-in">
            {/* Same document and width as the printout; sandbox keeps scripts disabled */}
            <iframe
              title="Pré-visualização da nota"
              sandbox="allow-same-origin"
              srcDoc={buildReceiptDocument(buildReceiptText())}
              onLoad={e => setPreviewHeight(e.currentTarget.contentDocument?.body.scrollHeight ?? 0)}
              className="block mx-auto border-0"
              style={{ width: RECEIPT_SCREEN_WIDTH, height: previewHeight }}
            />
          </div>
        )}

        <Button variant="outline" onClick={() => onOpenChange(false)} className="w-full">
          Não imprimir
        </Button>
      </DialogContent>
    </Dialog>
  );
}
