"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type Product = {
  id: number | string;
  name: string;
  image?: string;
  price?: number;
  variants?: any[];
  sizes?: string[];
  stock?: Record<string, Record<string, number>>;
};

type SaleItem = {
  product_id: number | string;
  name: string;
  color: string;
  size: string;
  quantity: number;
  price: number;
};

export default function ManualSalesPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);

  const [productId, setProductId] = useState("");
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState("");
  const [customer, setCustomer] = useState("");
  const [payment, setPayment] = useState("Efectivo");

  const [cart, setCart] = useState<SaleItem[]>([]);
  const [savedSale, setSavedSale] = useState<any>(null);
  const [sales, setSales] = useState<any[]>([]);
  const [loadingSales, setLoadingSales] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setChecking(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => setUser(session?.user ?? null)
    );

    return () => listener.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (user) {
      void loadProducts();
      void loadSales();
    }
  }, [user]);

  async function loadSales() {
    setLoadingSales(true);
    const { data, error } = await supabase
      .from("manual_sales")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error cargando ventas manuales:", error);
      alert("No se ha podido cargar el historial de ventas.");
    } else {
      setSales(data ?? []);
    }
    setLoadingSales(false);
  }

  async function loadProducts() {
    setLoading(true);

    const { data, error } = await supabase
      .from("products")
      .select("id, name, image, price, variants, sizes, stock")
      .order("name", { ascending: true });

    if (error) {
      console.error(error);
      alert("No se han podido cargar los productos.");
    } else {
      setProducts(data ?? []);
    }

    setLoading(false);
  }

  // IMPORTANTE: los IDs de Supabase son numéricos.
  const selectedProduct = products.find(
    (p) => String(p.id) === String(productId)
  );

  const colors =
    selectedProduct?.variants && selectedProduct.variants.length > 0
      ? selectedProduct.variants
          .filter((variant: any) => variant?.color)
          .map((variant: any) => variant.color)
      : ["Único"];

  const selectedVariant = selectedProduct?.variants?.find(
    (variant: any) => variant.color === color
  );

  const sizes =
    selectedVariant?.sizes && selectedVariant.sizes.length > 0
      ? selectedVariant.sizes
      : selectedProduct?.sizes && selectedProduct.sizes.length > 0
        ? selectedProduct.sizes
        : ["Única"];

  const availableStock = Number(
    selectedProduct?.stock?.[color]?.[size] ?? 0
  );

  const alreadyAdded = cart
    .filter(
      (item) =>
        String(item.product_id) === String(productId) &&
        item.color === color &&
        item.size === size
    )
    .reduce((sum, item) => sum + item.quantity, 0);

  const remainingStock = Math.max(0, availableStock - alreadyAdded);

  function changeProduct(id: string) {
    setProductId(id);
    setColor("");
    setSize("");
    setQuantity(1);

    const product = products.find((p) => String(p.id) === String(id));
    setPrice(product?.price != null ? String(product.price) : "");
  }

  function addToCart() {
    if (!selectedProduct) {
      alert("Selecciona un producto.");
      return;
    }

    if (!color || !size) {
      alert("Selecciona color y talla.");
      return;
    }

    if (price === "" || Number(price) < 0) {
      alert("Introduce un precio válido.");
      return;
    }

    if (!Number.isInteger(quantity) || quantity < 1) {
      alert("Introduce una cantidad válida.");
      return;
    }

    if (quantity > remainingStock) {
      alert(`Solo quedan ${remainingStock} unidades disponibles.`);
      return;
    }

    const newItem: SaleItem = {
      product_id: selectedProduct.id,
      name: selectedProduct.name,
      color,
      size,
      quantity,
      price: Number(price),
    };

    setCart((prev) => [...prev, newItem]);

    setProductId("");
    setColor("");
    setSize("");
    setQuantity(1);
    setPrice("");
  }

  function removeItem(index: number) {
    setCart((prev) => prev.filter((_, i) => i !== index));
  }

  const total = cart.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );

  function escapeHtml(value: unknown) {
    return String(value ?? "").replace(/[&<>"']/g, (character) => {
      const entities: Record<string, string> = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      };
      return entities[character];
    });
  }

  function fillAndPrintTicket(printWindow: Window, sale: any) {
    const items = (sale.items || []).map((item: SaleItem) => `
      <div class="item">
        <strong>${escapeHtml(item.name)}</strong>
        <div>${escapeHtml(item.color)} · Talla ${escapeHtml(item.size)}</div>
        <div>${Number(item.quantity)} × ${Number(item.price).toFixed(2)} €</div>
        <div class="subtotal">${(Number(item.quantity) * Number(item.price)).toFixed(2)} €</div>
      </div>
    `).join("");

    printWindow.document.open();
    printWindow.document.write(`<!doctype html>
      <html lang="es">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Ticket ${escapeHtml(sale.ticket_number)}</title>
        <style>
          @page { size: 58mm 200mm; margin: 0; }
          * { box-sizing: border-box; }
          body { width: 58mm; margin: 0; padding: 3mm; color: #000; background: #fff; font: 11px Arial, sans-serif; }
          header, footer { text-align: center; }
          h1 { font-size: 17px; margin: 0 0 5px; }
          h2 { font-size: 16px; margin: 12px 0; }
          p { margin: 5px 0; }
          hr { border: 0; border-top: 1px dashed #000; margin: 9px 0; }
          .item { margin: 9px 0; }
          .subtotal { text-align: right; }
          @media screen { body { margin: 12px auto; box-shadow: 0 0 8px #bbb; } }
        </style>
      </head>
      <body>
        <header><h1>KIGOBESHOP</h1><p>💜 Gracias por tu compra 💜</p></header>
        <p>Ticket Nº ${escapeHtml(sale.ticket_number)}</p>
        <p>${escapeHtml(new Date(sale.created_at).toLocaleString("es-ES"))}</p>
        ${sale.customer_name ? `<p>Cliente: ${escapeHtml(sale.customer_name)}</p>` : ""}
        <hr />
        ${items}
        <hr />
        <h2>TOTAL: ${Number(sale.total).toFixed(2)} €</h2>
        <p>Pago: ${escapeHtml(sale.payment_method)}</p>
        <hr />
        <footer><p>¡Gracias por confiar en KigobeShop!</p><p>Esperamos que disfrutes muchísimo de tu compra 💜</p></footer>
        <script>
          window.onload = function () {
            setTimeout(function () { window.focus(); window.print(); }, 350);
          };
          window.onafterprint = function () { window.close(); };
        <\/script>
      </body>
      </html>`);
    printWindow.document.close();
  }

  function openTicketWindow(sale: any) {
    const printWindow = window.open("", "_blank", "width=420,height=700");
    if (!printWindow) {
      alert("El navegador ha bloqueado la ventana del ticket. Permite las ventanas emergentes para esta página e inténtalo de nuevo.");
      return;
    }
    fillAndPrintTicket(printWindow, sale);
  }

  async function confirmSale() {
    if (cart.length === 0) {
      alert("Añade al menos un producto.");
      return;
    }

    if (!user) {
      alert("Tu sesión ha caducado. Inicia sesión de nuevo.");
      return;
    }

    const confirmed = window.confirm(
      `¿Confirmar venta por ${total.toFixed(2)} €?\n\nSe descontará el stock.`
    );

    if (!confirmed) return;

    // Abrimos la ventana desde el clic del usuario para evitar que el navegador bloquee la impresión.
    const printWindow = window.open("", "_blank", "width=420,height=700");
    if (!printWindow) {
      alert("Permite las ventanas emergentes para esta página y vuelve a confirmar la venta.");
      return;
    }

    setLoading(true);

    try {
      // Volvemos a leer el stock actualizado desde Supabase.
     const productIds = Array.from(
  new Set(cart.map((item) => item.product_id))
);

      const { data: currentProducts, error: stockError } = await supabase
        .from("products")
        .select("id, name, stock")
        .in("id", productIds);

      if (stockError) throw stockError;

      // Validar stock de todos los artículos antes de descontar.
      for (const item of cart) {
        const product = currentProducts?.find(
          (p) => String(p.id) === String(item.product_id)
        );

        const currentStock = Number(
          product?.stock?.[item.color]?.[item.size] ?? 0
        );

        const quantityForVariant = cart
          .filter(
            (cartItem) =>
              String(cartItem.product_id) === String(item.product_id) &&
              cartItem.color === item.color &&
              cartItem.size === item.size
          )
          .reduce((sum, cartItem) => sum + cartItem.quantity, 0);

        if (currentStock < quantityForVariant) {
          throw new Error(
            `Stock insuficiente para ${item.name} (${item.color}, ${item.size}). Disponible: ${currentStock}`
          );
        }
      }

      // Preparar el nuevo stock agrupado por producto.
      const updatedStocks = new Map<string, any>();

      for (const item of cart) {
        const key = String(item.product_id);

        if (!updatedStocks.has(key)) {
          const product = currentProducts?.find(
            (p) => String(p.id) === key
          );

          updatedStocks.set(key, {
            id: item.product_id,
            stock: { ...(product?.stock ?? {}) },
          });
        }

        const current = updatedStocks.get(key);
        const colorStock = { ...(current.stock[item.color] ?? {}) };

        colorStock[item.size] =
          Number(colorStock[item.size] ?? 0) - item.quantity;

        current.stock[item.color] = colorStock;
      }

      // Guardar primero la venta.
      const { data: sale, error: saleError } = await supabase
        .from("manual_sales")
        .insert({
          items: cart,
          total,
          payment_method: payment,
          customer_name: customer || null,
        })
        .select()
        .single();

      if (saleError) throw saleError;

      // Actualizar stock de cada producto.
     const updatedStockProducts = Array.from(updatedStocks.values());

for (let i = 0; i < updatedStockProducts.length; i++) {
  const product = updatedStockProducts[i];
        const { error } = await supabase
          .from("products")
          .update({ stock: product.stock })
          .eq("id", product.id);

        if (error) {
          console.error(error);
          alert(
            "La venta se guardó, pero hubo un problema actualizando el stock. Revisa el inventario."
          );
          throw error;
        }
      }

      fillAndPrintTicket(printWindow, sale);
      setSavedSale(null);
      setCart([]);
      setCustomer("");
      setProductId("");
      setColor("");
      setSize("");
      setPrice("");
      setQuantity(1);

      await loadProducts();
      await loadSales();

      alert("¡Venta registrada correctamente! 💜");
    } catch (error: any) {
      console.error(error);
      if (printWindow && !printWindow.closed) printWindow.close();
      alert(error.message || "No se pudo completar la venta.");
    }

    setLoading(false);
  }

  const todayKey = new Date().toLocaleDateString("es-ES");
  const monthKey = `${new Date().getMonth()}-${new Date().getFullYear()}`;
  const salesToday = sales.filter((sale) =>
    new Date(sale.created_at).toLocaleDateString("es-ES") === todayKey
  );
  const salesThisMonth = sales.filter((sale) => {
    const date = new Date(sale.created_at);
    return `${date.getMonth()}-${date.getFullYear()}` === monthKey;
  });
  const totalToday = salesToday.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const totalThisMonth = salesThisMonth.reduce((sum, sale) => sum + Number(sale.total || 0), 0);

  if (checking) {
    return <main style={{ padding: 24 }}>Comprobando sesión...</main>;
  }

  if (!user) {
    return (
      <main style={{ padding: 24 }}>
        <h1>Ventas manuales</h1>
        <p>Inicia sesión desde el administrador.</p>
        <button onClick={() => router.push("/admin")}>
          Ir al administrador
        </button>
      </main>
    );
  }

  return (
    <main style={pageStyle}>
      <div className="no-print">
        <button onClick={() => router.push("/admin")} style={buttonStyle}>
          ← Volver al administrador
        </button>

        <h1 style={{ color: "#7e22ce", marginTop: 25 }}>
          💵 Ventas manuales
        </h1>

        <p>
          Registra ventas realizadas por WhatsApp, Instagram o en persona.
        </p>

        <button onClick={loadProducts} disabled={loading} style={buttonStyle}>
          {loading ? "Actualizando..." : "🔄 Actualizar productos y stock"}
        </button>

        <div id="formulario-anadir-producto" style={cardStyle}>
          <h2>➕ Añadir producto a la venta</h2>
          <p style={{ marginTop: 0, color: "#6b21a8" }}>
            Puedes añadir varias prendas: selecciona un producto, pulsa «Añadir a la venta» y repite el proceso para cada prenda.
          </p>

          <label style={labelStyle}>Producto</label>

          <select
            value={productId}
            onChange={(e) => changeProduct(e.target.value)}
            style={inputStyle}
          >
            <option value="">Selecciona un producto</option>

            {products.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
              </option>
            ))}
          </select>

          {selectedProduct && (
            <>
              <label style={labelStyle}>Color</label>

              <select
                value={color}
                onChange={(e) => {
                  setColor(e.target.value);
                  setSize("");
                }}
                style={inputStyle}
              >
                <option value="">Selecciona color</option>

                {colors.map((c: string) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              {color && (
                <>
                  <label style={labelStyle}>Talla</label>

                  <select
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    style={inputStyle}
                  >
                    <option value="">Selecciona talla</option>

                    {sizes.map((s: string) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {color && size && (
                <div style={stockBox}>
                  📦 Stock disponible: <strong>{availableStock}</strong>
                  <br />
                  🛒 Ya añadido a esta venta: <strong>{alreadyAdded}</strong>
                  <br />
                  ✅ Puedes añadir: <strong>{remainingStock}</strong>
                </div>
              )}

              <label style={labelStyle}>Cantidad</label>

              <input
                type="number"
                min="1"
                max={remainingStock || 1}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                style={inputStyle}
              />

              <label style={labelStyle}>Precio de venta (€)</label>

              <input
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Ej. 19.95"
                style={inputStyle}
              />

              <button onClick={addToCart} style={buttonStyle}>
                ➕ Añadir a la venta
              </button>
            </>
          )}
        </div>

        {cart.length > 0 && (
          <div style={cardStyle}>
            <h2>🛍️ Productos de esta venta</h2>

            {cart.map((item, index) => (
              <div key={index} style={cartItemStyle}>
                <div>
                  <strong>{item.name}</strong>
                  <div>
                    {item.color} · Talla {item.size}
                  </div>
                  <div>
                    {item.quantity} × {item.price.toFixed(2)} €
                  </div>
                  <strong>
                    {(item.quantity * item.price).toFixed(2)} €
                  </strong>
                </div>

                <button
                  onClick={() => removeItem(index)}
                  style={removeButton}
                >
                  ✕
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                document
                  .getElementById("formulario-anadir-producto")
                  ?.scrollIntoView({ behavior: "smooth", block: "start" })
              }
              style={{ ...buttonStyle, width: "100%", background: "#9333ea" }}
            >
              ➕ AÑADIR OTRA PRENDA
            </button>

            <h2 style={{ textAlign: "right" }}>
              TOTAL: {total.toFixed(2)} €
            </h2>

            <label style={labelStyle}>Nombre de la clienta (opcional)</label>

            <input
              value={customer}
              onChange={(e) => setCustomer(e.target.value)}
              placeholder="Nombre"
              style={inputStyle}
            />

            <label style={labelStyle}>Forma de pago</label>

            <select
              value={payment}
              onChange={(e) => setPayment(e.target.value)}
              style={inputStyle}
            >
              <option>Efectivo</option>
              <option>Bizum</option>
              <option>Tarjeta</option>
              <option>Transferencia</option>
            </select>

            <button
              onClick={confirmSale}
              disabled={loading}
              style={{ ...buttonStyle, width: "100%", marginTop: 15 }}
            >
              {loading ? "Registrando venta..." : "✅ CONFIRMAR VENTA"}
            </button>
          </div>
        )}

      </div>

      <div className="no-print" style={cardStyle}>
        <h2>📋 Historial de ventas</h2>
        <button onClick={loadSales} disabled={loadingSales} style={buttonStyle}>
          {loadingSales ? "Actualizando historial..." : "🔄 Actualizar historial"}
        </button>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginTop: 16 }}>
          <div style={summaryBoxStyle}>
            <div>💰 Vendido hoy</div>
            <strong>{totalToday.toFixed(2)} €</strong>
            <small>{salesToday.length} ventas</small>
          </div>
          <div style={summaryBoxStyle}>
            <div>📅 Vendido este mes</div>
            <strong>{totalThisMonth.toFixed(2)} €</strong>
            <small>{salesThisMonth.length} ventas</small>
          </div>
        </div>

        {loadingSales ? (
          <p>Cargando ventas...</p>
        ) : sales.length === 0 ? (
          <p>Aún no hay ventas registradas.</p>
        ) : (
          sales.map((sale) => (
            <div key={sale.id} style={historyItemStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <strong>🧾 Ticket #{sale.ticket_number}</strong>
                <strong style={{ color: "#7e22ce" }}>{Number(sale.total).toFixed(2)} €</strong>
              </div>
              <small>{new Date(sale.created_at).toLocaleString("es-ES")}</small>
              {sale.customer_name && <div>👤 {sale.customer_name}</div>}
              <div>💳 {sale.payment_method}</div>
              <div style={{ marginTop: 8 }}>
                {(sale.items || []).map((item: SaleItem, index: number) => (
                  <div key={index}>
                    {item.quantity} × {item.name} — {item.color}, {item.size}
                  </div>
                ))}
              </div>
              <button onClick={() => openTicketWindow(sale)} style={buttonStyle}>
                🧾 Ver ticket / imprimir
              </button>
            </div>
          ))
        )}
      </div>

      <style jsx global>{`
        @media print {
          body {
            background: white !important;
          }

          body * {
            visibility: hidden !important;
          }

          .ticket,
          .ticket * {
            visibility: visible !important;
          }

          .ticket {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 58mm !important;
            max-width: 58mm !important;
            margin: 0 !important;
            padding: 3mm !important;
            color: black !important;
            background: white !important;
            font-family: Arial, sans-serif !important;
            font-size: 11px !important;
          }

          .ticket h2 {
            font-size: 16px !important;
          }

          .ticket p {
            font-size: 11px !important;
          }

          .ticket hr {
            border: none !important;
            border-top: 1px dashed black !important;
          }

          @page {
            margin: 0;
            size: 58mm auto;
          }
        }
      `}</style>
    </main>
  );
}


const pageStyle: React.CSSProperties = {
  maxWidth: 850,
  margin: "30px auto",
  padding: 20,
};

const cardStyle: React.CSSProperties = {
  background: "#fff",
  border: "1px solid #e5e7eb",
  borderRadius: 14,
  padding: 20,
  marginTop: 20,
  boxShadow: "0 2px 8px rgba(0,0,0,0.04)",
};

const buttonStyle: React.CSSProperties = {
  padding: "12px 18px",
  background: "#7e22ce",
  color: "white",
  border: 0,
  borderRadius: 8,
  cursor: "pointer",
  marginTop: 10,
};

const labelStyle: React.CSSProperties = {
  display: "block",
  marginTop: 15,
  marginBottom: 6,
  fontWeight: "bold",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: 12,
  borderRadius: 8,
  border: "1px solid #ddd",
  marginBottom: 8,
  boxSizing: "border-box",
};

const stockBox: React.CSSProperties = {
  background: "#f3e8ff",
  padding: 12,
  borderRadius: 8,
  marginTop: 10,
  color: "#6b21a8",
};

const summaryBoxStyle: React.CSSProperties = {
  background: "#f3e8ff",
  color: "#6b21a8",
  padding: 14,
  borderRadius: 10,
  display: "flex",
  flexDirection: "column",
  gap: 6,
};

const historyItemStyle: React.CSSProperties = {
  border: "1px solid #e9d5ff",
  borderRadius: 10,
  padding: 14,
  marginTop: 14,
  background: "#fff",
};

const cartItemStyle: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  borderBottom: "1px solid #eee",
  padding: "12px 0",
};

const removeButton: React.CSSProperties = {
  border: 0,
  background: "#fee2e2",
  color: "#b91c1c",
  padding: 10,
  borderRadius: 8,
  cursor: "pointer",
};
