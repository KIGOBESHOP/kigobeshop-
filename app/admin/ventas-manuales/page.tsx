"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

type Product = {
  id: string;
  name: string;
  image?: string;
  price?: number;
  variants?: any[];
  sizes?: string[];
  stock?: Record<string, Record<string, number>>;
};

type SaleItem = {
  product_id: string;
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
    if (user) void loadProducts();
  }, [user]);

  async function loadProducts() {
    setLoading(true);

    const { data, error } = await supabase
      .from("products")
      .select("id, name, image, price, variants, sizes, stock")
      .order("name");

    if (error) {
      console.error(error);
      alert("No se pudieron cargar los productos.");
    } else {
      setProducts(data ?? []);
    }

    setLoading(false);
  }

  const selectedProduct = products.find((p) => p.id === productId);

  const colors =
    selectedProduct?.variants?.length
      ? selectedProduct.variants
          .filter((v: any) => v.color)
          .map((v: any) => v.color)
      : ["Único"];

  const selectedVariant = selectedProduct?.variants?.find(
    (v: any) => v.color === color
  );

  const sizes =
    selectedVariant?.sizes?.length
      ? selectedVariant.sizes
      : selectedProduct?.sizes?.length
        ? selectedProduct.sizes
        : ["Única"];

  const availableStock = Number(
    selectedProduct?.stock?.[color]?.[size] ?? 0
  );

  function changeProduct(id: string) {
    setProductId(id);
    setColor("");
    setSize("");
    setPrice("");
  }

  function addToCart() {
    if (!selectedProduct || !color || !size || !price) {
      alert("Selecciona producto, color, talla y precio.");
      return;
    }

    if (quantity < 1 || quantity > availableStock) {
      alert(`Solo quedan ${availableStock} unidades disponibles.`);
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

  async function confirmSale() {
    if (cart.length === 0) {
      alert("Añade al menos un producto.");
      return;
    }

    if (!user) {
      alert("Tu sesión ha caducado.");
      return;
    }

    setLoading(true);

    try {
      // Comprobar nuevamente el stock antes de vender
      for (const item of cart) {
        const product = products.find((p) => p.id === item.product_id);
        const currentStock = Number(
          product?.stock?.[item.color]?.[item.size] ?? 0
        );

        if (currentStock < item.quantity) {
          throw new Error(
            `Stock insuficiente para ${item.name} (${item.color}, ${item.size}).`
          );
        }
      }

      // Descontar stock
      for (const item of cart) {
        const product = products.find((p) => p.id === item.product_id);
        if (!product) continue;

        const newStock = { ...(product.stock ?? {}) };
        const colorStock = { ...(newStock[item.color] ?? {}) };

        colorStock[item.size] =
          Number(colorStock[item.size] ?? 0) - item.quantity;

        newStock[item.color] = colorStock;

        const { error } = await supabase
          .from("products")
          .update({ stock: newStock })
          .eq("id", item.product_id);

        if (error) throw error;
      }

      // Guardar venta
      const { data, error } = await supabase
        .from("manual_sales")
        .insert({
          items: cart,
          total,
          payment_method: payment,
          customer_name: customer || null,
        })
        .select()
        .single();

      if (error) throw error;

      setSavedSale(data);
      setCart([]);
      setCustomer("");
      await loadProducts();

      alert("¡Venta registrada y stock actualizado! 💜");
    } catch (error: any) {
      console.error(error);
      alert(error.message || "No se pudo registrar la venta.");
    }

    setLoading(false);
  }

  function printTicket() {
    window.print();
  }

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
          {loading ? "Actualizando..." : "Actualizar productos y stock"}
        </button>

        <div style={cardStyle}>
          <h2>➕ Añadir producto a la venta</h2>

          <label style={labelStyle}>Producto</label>
          <select
            value={productId}
            onChange={(e) => changeProduct(e.target.value)}
            style={inputStyle}
          >
            <option value="">Selecciona un producto</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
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

              {color && size && (
                <div style={stockBox}>
                  📦 Stock disponible: <strong>{availableStock}</strong>
                </div>
              )}

              <label style={labelStyle}>Cantidad</label>
              <input
                type="number"
                min="1"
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
                </div>

                <button
                  onClick={() => removeItem(index)}
                  style={removeButton}
                >
                  ✕
                </button>
              </div>
            ))}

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

        {savedSale && (
          <div style={cardStyle}>
            <h2>✅ Venta registrada</h2>
            <p>Ticket número: {savedSale.ticket_number}</p>
            <button onClick={printTicket} style={buttonStyle}>
              🧾 IMPRIMIR TICKET
            </button>
            <button
              onClick={() => setSavedSale(null)}
              style={{ ...buttonStyle, marginLeft: 10 }}
            >
              Nueva venta
            </button>
          </div>
        )}
      </div>

      {savedSale && (
        <div className="ticket">
          <div style={{ textAlign: "center" }}>
            <h2>KIGOBESHOP</h2>
            <p>💜 Gracias por tu compra 💜</p>
          </div>

          <p>Ticket Nº {savedSale.ticket_number}</p>
          <p>{new Date(savedSale.created_at).toLocaleString("es-ES")}</p>
          <hr />

          {savedSale.items.map((item: SaleItem, index: number) => (
            <div key={index} style={{ marginBottom: 10 }}>
              <strong>{item.name}</strong>
              <div>
                {item.color} · Talla {item.size}
              </div>
              <div>
                {item.quantity} × {item.price.toFixed(2)} €
              </div>
              <div style={{ textAlign: "right" }}>
                {(item.quantity * item.price).toFixed(2)} €
              </div>
            </div>
          ))}

          <hr />
          <h2>TOTAL: {Number(savedSale.total).toFixed(2)} €</h2>
          <p>Pago: {savedSale.payment_method}</p>

          {savedSale.customer_name && (
            <p>Cliente: {savedSale.customer_name}</p>
          )}

          <hr />
          <div style={{ textAlign: "center" }}>
            <p>¡Gracias por confiar en KigobeShop!</p>
            <p>Esperamos que disfrutes muchísimo de tu compra 💜</p>
          </div>
        </div>
      )}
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
