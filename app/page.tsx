"use client";

import { useState, useMemo, useCallback, useEffect, useRef } from "react";
import Header from "@/components/Header";
import Hero from "@/components/Hero";
import Categories from "@/components/Categories";
import ProductCard from "@/components/ProductCard";
import CartDrawer from "@/components/CartDrawer";
import Footer from "@/components/Footer";
import { products, categories, type Product } from "@/lib/products";
import { supabase } from "@/lib/supabase";
import CheckoutForm from "@/components/CheckoutForm";
import CookieBanner from "@/components/CookieBanner";
import { syncAnonymousCart } from "@/lib/cartTracking";

type CartItem = {
  cartKey: string;
  product: Product;
  qty: number;
  selectedColor?: string;
  selectedImage?: string;
  selectedSize?: string;
};

type CustomerData = {
  name: string;
  surname: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  shippingMethod: string;
  acceptTerms: boolean;
  acknowledgePrivacy: boolean;
};

export default function Home() {
  const [cart, setCart] = useState<CartItem[]>([]);
  
  const [customerData, setCustomerData] = useState<CustomerData>({
    name: "",
    surname: "",
    email: "",
    phone: "",
    address: "",
    city: "",
    postalCode: "",
    shippingMethod: "standard",
    acceptTerms: false,
    acknowledgePrivacy: false,
  });

  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const checkoutSubmitting = useRef(false);
  const [favorites, setFavorites] = useState<number[]>([]);
  const [storageLoaded, setStorageLoaded] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const [activeFilter, setActiveFilter] = useState("Todos");
  const [dbProducts, setDbProducts] = useState<Product[]>([]);
  const [, setDbProductsLoaded] = useState(false);
  const [sortBy, setSortBy] = useState("destacados");
  const [categoryGender, setCategoryGender] = useState("");

  const handleCategoryClick = (category: string) => {
    if (category === "Todos" || category === "Ropa" || category === "Bolsos") {
      setActiveFilter(category);
      setCategoryGender("");
    } else {
      setCategoryGender(category);
      setActiveFilter("Todos");
    }

    document.getElementById("productos")?.scrollIntoView({
      behavior: "smooth",
    });
  };

  const [badgeKey, setBadgeKey] = useState(0);
  const [toast, setToast] = useState("");
  const [emailSubscribed, setEmailSubscribed] = useState(false);
  const [showAllNovedades, setShowAllNovedades] = useState(false);

  // 🚨 CORREGIDO: Sincronización radical inmediata del carro al cargar la Home
 // 🚨 TRUCO DEFINITIVO: Detectar si venimos de pagar y aniquilar el carrito
  useEffect(() => {
    try {
      if (typeof window !== "undefined" && window.location.search.includes("clear=true")) {
        localStorage.clear();
        sessionStorage.clear();
        setCart([]);
        window.history.replaceState({}, document.title, "/");
        setStorageLoaded(true);
        return;
      }

      const savedCart = localStorage.getItem("kigobeshop-cart");
      const savedFavorites = localStorage.getItem("kigobeshop-favorites");

      if (!savedCart || savedCart === "[]" || savedCart === "{}") {
        setCart([]);
      } else {
        const parsedCart = JSON.parse(savedCart);
        setCart(
          parsedCart.map((item: any) => ({
            ...item,
            cartKey: item.cartKey ?? `${item.product.id}::${item.selectedColor ?? ""}`,
          }))
        );
      }

      if (savedFavorites) {
        setFavorites(JSON.parse(savedFavorites));
      }
    } catch (error) {
      console.error("Error al cargar los datos guardados", error);
    }
        setStorageLoaded(true);
  }, []);

  useEffect(() => {
    if (!storageLoaded) return;
    localStorage.setItem("kigobeshop-cart", JSON.stringify(cart));
    localStorage.setItem("kigobeshop-favorites", JSON.stringify(favorites));
    void syncAnonymousCart(cart);
  }, [cart, favorites, storageLoaded]);

  useEffect(() => {
    let cancelled = false;

    async function loadDbProducts() {
      try {
        const { data, error } = await supabase
          .from("products")
          .select("*");

        if (error) throw error;

        const loadedProducts: Product[] = (data ?? []).map((p) => ({
          id: 1000000 + Number(p.id),
          name: p.name,
          category: p.category,
          collection: p.collection,
          price: Number(p.price),
          ...(p.old_price != null ? { oldPrice: Number(p.old_price) } : {}),
          image: p.image,
          description: p.description ?? "",
          ...(p.tag === "NUEVO" || p.tag === "OFERTA" || p.tag === "TRENDING" ? { tag: p.tag } : {}),
         sizes: Array.isArray(p.sizes) ? p.sizes : [],
variants: Array.isArray(p.variants) ? p.variants : [],
stock: p.stock && typeof p.stock === "object" ? p.stock : {},
        }));

        if (!cancelled) {
          setDbProducts(loadedProducts);
        }
      } catch (error) {
        console.error("Error al cargar productos de Supabase:", error);
      } finally {
        if (!cancelled) {
          setDbProductsLoaded(true);
        }
      }
    }

    loadDbProducts();

    return () => {
      cancelled = true;
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 9000);
  }, []);

  const addToCart = useCallback(
    (
      product: Product,
      variant?: { color: string; image: string },
      size?: string
    ) => {
      const cartKey = `${product.id}::${variant?.color ?? ""}::${size ?? ""}`;

      setCart((prev) => {
        const existing = prev.find((item) => item.cartKey === cartKey);

        if (existing) {
          return prev.map((item) =>
            item.cartKey === cartKey ? { ...item, qty: item.qty + 1 } : item
          );
        }

        return [
          ...prev,
          {
            cartKey,
            product,
            qty: 1,
            ...(variant ? { selectedColor: variant.color, selectedImage: variant.image } : {}),
            ...(size ? { selectedSize: size } : {}),
          },
        ];
      });

      setBadgeKey((k) => k + 1);
      showToast(
        `${product.name}${variant ? ` (${variant.color})` : ""}${size ? ` - Talla ${size}` : ""} añadido al carrito`
      );
    },
    [showToast]
  );
 
  const increaseQty = (cartKey: string) => {
    setCart((prev) =>
      prev.map((item) => item.cartKey === cartKey ? { ...item, qty: item.qty + 1 } : item)
    );
  };

  const decreaseQty = (cartKey: string) => {
    setCart((prev) =>
      prev
        .map((item) => item.cartKey === cartKey ? { ...item, qty: item.qty - 1 } : item)
        .filter((item) => item.qty > 0)
    );
  };

  const removeFromCart = (cartKey: string) => {
    setCart((prev) => prev.filter((item) => item.cartKey !== cartKey));
  };

  const toggleFavorite = (id: number) => {
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((f) => f !== id) : [...prev, id]
    );
    setBadgeKey((k) => k + 1);
  };

  const checkout = () => {
    setCheckoutOpen(true);
  };

  const handleCustomerChange = (data: CustomerData) => {
    setCustomerData(data);
  };

 const handleCheckoutSubmit = async (couponCode: string) => {
    if (checkoutSubmitting.current) return;
    const isPickup = customerData.shippingMethod === "pickup";

if (
  !customerData.name.trim() ||
  !customerData.surname.trim() ||
  !customerData.email.trim() ||
  !customerData.phone.trim() ||
  !customerData.acceptTerms ||
  !customerData.acknowledgePrivacy ||
  (
    !isPickup &&
    (
      !customerData.address.trim() ||
      !customerData.city.trim() ||
      !customerData.postalCode.trim()
    )
  )
) {
  showToast("Completa tus datos y acepta las condiciones legales para continuar.");
  return;
}
    
    if (cart.length === 0) {
      showToast("Tu carrito está vacío.");
      return;
    }

    try {
      checkoutSubmitting.current = true;

      const response = await fetch("/api/pago", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
  couponCode,
  customer: {
            name: customerData.name.trim(),
            surname: customerData.surname.trim(),
            email: customerData.email.trim(),
            phone: customerData.phone.trim(),
            address: customerData.address.trim(),
            city: customerData.city.trim(),
            postalCode: customerData.postalCode.trim(),
            shippingMethod: customerData.shippingMethod,
          },
          items: cart.map((item) => ({
            productId: item.product.id,
            qty: item.qty,
            selectedSize: item.selectedSize ?? "",
            selectedColor: item.selectedColor ?? "",
            selectedImage: item.selectedImage ?? item.product.image,
          })),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        checkoutSubmitting.current = false;
        showToast(result.error ?? "No se ha podido preparar el pago.");
        return;
      }

      const form = document.createElement("form");
      form.method = "POST";
      form.action = result.action;

      Object.entries(result.fields as Record<string, string>).forEach(([name, value]) => {
        const input = document.createElement("input");
        input.type = "hidden";
        input.name = name;
        input.value = value;
        form.appendChild(input);
      });

      document.body.appendChild(form);

      try {
        localStorage.removeItem("kigobeshop-cart");
        sessionStorage.clear();
        setCart([]);
      } catch (err) {}

      form.submit();
    } catch {
      checkoutSubmitting.current = false;
      showToast("No se ha podido conectar con el TPV.");
    }
  };

  const handleSubscribe = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
   setEmailSubscribed(true);
    setTimeout(() => setEmailSubscribed(false), 4000);
    (e.target as HTMLFormElement).reset();
  };

  const cartCount = cart.reduce((sum, i) => sum + i.qty, 0);
const cartSubtotal = cart.reduce(
  (sum, item) => sum + item.product.price * item.qty,
  0
);
  const filteredProducts = useMemo(() => {
    let list = [...dbProducts];

    if (categoryGender !== "") {
      list = list.filter((p) => p.collection === categoryGender);
    } else if (activeFilter !== "Todos") {
      list = list.filter((p) => p.category === activeFilter);
    }

    switch (sortBy) {
      case "precio-asc":
        list.sort((a, b) => a.price - b.price);
        break;
      case "precio-desc":
        list.sort((a, b) => b.price - a.price);
        break;
      case "ofertas":
        list = list
          .filter((p) => p.oldPrice)
          .sort((a, b) => {
            const aDisc = a.oldPrice ? (a.oldPrice - a.price) / a.oldPrice : 0;
            const bDisc = b.oldPrice ? (b.oldPrice - b.price) / b.oldPrice : 0;
            return bDisc - aDisc;
          });
        break;
      default:
        break;
    }

    return list;
  }, [activeFilter, sortBy, categoryGender, dbProducts]);

  return (
    <main>
      <Header
        cartCount={cartCount}
        favCount={favorites.length}
        badgeKey={badgeKey}
        onCartClick={() => setCartOpen(true)}
        onFavClick={() => setFavoritesOpen(true)}
      />

      <Hero />
      <Categories />

      {/* SECCIÓN TRENDING */}
      <section
        className="section"
        id="trending"
        style={{
          paddingTop: "clamp(42px, 6vw, 76px)",
          paddingBottom: "clamp(46px, 6vw, 78px)",
          background: "linear-gradient(180deg, #ffffff 0%, #fcfaff 100%)",
        }}
      >
        <div
          style={{
            maxWidth: 1180,
            margin: "0 auto 30px",
            padding: "0 18px",
            textAlign: "center",
          }}
        >
          <p
            style={{
              margin: "0 0 9px",
              color: "#8b5ab5",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "2.5px",
              textTransform: "uppercase",
            }}
          >
            LO MÁS DESTACADO
          </p>
          <h2
            style={{
              margin: 0,
              color: "#35213f",
              fontSize: "clamp(30px, 4vw, 43px)",
              lineHeight: 1.12,
              fontWeight: 600,
              letterSpacing: "-1px",
            }}
          >
            Trending
          </h2>
          <p
            style={{
              margin: "12px 0 0",
              color: "#77707d",
              fontSize: 15,
              lineHeight: 1.6,
            }}
          >
            Las prendas que están marcando tendencia en KigobeShop.
          </p>
          <div
            style={{
              width: 54,
              height: 3,
              borderRadius: 99,
              background: "#a66bd0",
              margin: "18px auto 0",
            }}
          />
        </div>

        <div
          className="productGrid"
          style={{
            maxWidth: 1180,
            margin: "0 auto",
            padding: "0 18px",
            rowGap: 30,
            columnGap: 22,
          }}
        >
          {dbProducts.filter((product) => product.tag === "TRENDING").length > 0 ? (
            dbProducts
              .filter((product) => product.tag === "TRENDING")
              .map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  isFavorite={favorites.includes(product.id)}
                  onAddToCart={(variant, size) => addToCart(product, variant, size)}
                  onToggleFavorite={() => toggleFavorite(product.id)}
                />
              ))
          ) : (
            <div className="noResults">
              Próximamente descubrirás aquí nuestras prendas en tendencia.
            </div>
          )}
        </div>
      </section>



      <section
        className="section"
        id="novedades"
        style={{
          paddingTop: "clamp(42px, 6vw, 76px)",
          paddingBottom: "clamp(46px, 6vw, 78px)",
          background: "linear-gradient(180deg, #fcfaff 0%, #ffffff 100%)",
        }}
      >
        <div
          style={{
            maxWidth: 1180,
            margin: "0 auto 30px",
            padding: "0 18px",
            textAlign: "center",
          }}
        >
          <p
            style={{
              margin: "0 0 9px",
              color: "#8b5ab5",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "2.5px",
              textTransform: "uppercase",
            }}
          >
            RECIÉN LLEGADO A KIGOBESHOP
          </p>
          <h2
            style={{
              margin: 0,
              color: "#35213f",
              fontSize: "clamp(30px, 4vw, 43px)",
              lineHeight: 1.12,
              fontWeight: 600,
              letterSpacing: "-1px",
            }}
          >
            Novedades
          </h2>
          <p
            style={{
              margin: "12px 0 0",
              color: "#77707d",
              fontSize: 15,
              lineHeight: 1.6,
            }}
          >
            Descubre las prendas que acaban de llegar y encuentra tu próximo look favorito.
          </p>
          <div
            style={{
              width: 54,
              height: 3,
              borderRadius: 99,
              background: "#a66bd0",
              margin: "18px auto 0",
            }}
          />
        </div>

        {(() => {
          const novedades = dbProducts.filter((product) => product.tag === "NUEVO");
          const visibles = showAllNovedades ? novedades : novedades.slice(0, 4);

          return (
            <>
              <style jsx>{`
                /* En móvil, Novedades se convierte en un carrusel deslizable */
                @media (max-width: 600px) {
                  .novedadesProductGrid {
                    display: flex !important;
                    flex-wrap: nowrap !important;
                    gap: 10px !important;
                    overflow-x: auto !important;
                    overflow-y: hidden !important;
                    scroll-snap-type: x mandatory;
                    scroll-behavior: smooth;
                    -webkit-overflow-scrolling: touch;
                    scrollbar-width: none;
                    padding: 0 12px 12px !important;
                  }
                  .novedadesProductGrid::-webkit-scrollbar {
                    display: none;
                  }
                  .novedadesProductGrid :global(.productCard) {
                    flex: 0 0 calc((100% - 10px) / 2) !important;
                    width: calc((100% - 10px) / 2) !important;
                    min-width: 0 !important;
                    box-sizing: border-box;
                    scroll-snap-align: start;
                  }
                }
              `}</style>
              <div
                className="productGrid novedadesProductGrid"
                style={{
                  maxWidth: 1180,
                  margin: "0 auto",
                  padding: "0 18px",
                  rowGap: 30,
                  columnGap: 22,
                }}
              >
                {novedades.length > 0 ? (
                  visibles.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isFavorite={favorites.includes(product.id)}
                      onAddToCart={(variant, size) => addToCart(product, variant, size)}
                      onToggleFavorite={() => toggleFavorite(product.id)}
                    />
                  ))
                ) : (
                  <div className="noResults">
                    Próximamente encontrarás aquí nuestras novedades.
                  </div>
                )}
              </div>

              {novedades.length > 4 && (
                <div style={{ textAlign: "center", marginTop: 34, padding: "0 18px" }}>
                  <button
                    type="button"
                    onClick={() => setShowAllNovedades((current) => !current)}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 12,
                      minHeight: 48,
                      padding: "0 26px",
                      border: "1px solid #7e22ce",
                      borderRadius: 999,
                      background: showAllNovedades ? "#ffffff" : "#7e22ce",
                      color: showAllNovedades ? "#6b21a8" : "#ffffff",
                      fontSize: 13,
                      fontWeight: 700,
                      letterSpacing: "0.3px",
                      cursor: "pointer",
                      transition: "all 180ms ease",
                    }}
                  >
                    {showAllNovedades ? "Ver menos" : "Ver todas las novedades"}
                    <span aria-hidden="true">{showAllNovedades ? "↑" : "→"}</span>
                  </button>
                </div>
              )}
            </>
          );
        })()}
      </section>
     
                {/* SECCIÓN DE OFERTAS */}
      <section className="section" id="ofertas">
        <div className="sectionHeader">
          <h2>Ofertas</h2>
          <p>¡Tus prendas favoritas a precios especiales!</p>
        </div>

        <div className="productGrid">
          {dbProducts.filter((product) => product.tag === "OFERTA").length > 0 ? (
            dbProducts
              .filter((product) => product.tag === "OFERTA")
              .map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  isFavorite={favorites.includes(product.id)}
                  onAddToCart={(variant, size) =>
                    addToCart(product, variant, size)
                  }
                  onToggleFavorite={() => toggleFavorite(product.id)}
                />
              ))
          ) : (
            <div className="noResults">
              Próximamente encontrarás aquí nuestras ofertas.
            </div>
          )}
        </div>
      </section>

      {/* BANNER DE BIENVENIDA */}
      <section className="promotion" id="bienvenida">
        <div className="promoContent">
          <p className="promoLabel">BIENVENIDA A KIGOBESHOP</p>
          <h2>Tu estilo, tus reglas.</h2>
          <p>
            Descubre una moda que celebra quién eres.
            Ropa, bolsos y accesorios para mujer, tallas grandes y hombre.
            Encuentra tu estilo y vístete a tu manera.
          </p>
         <a href="#categorias" className="btnPrimary">
  DESCUBRIR LA TIENDA
</a>
        </div>
      </section>

      <section className="benefits" id="beneficios">
        <div className="benefitCard">
          <div className="benefitIcon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="1" y="3" width="15" height="13" rx="2" />
              <path d="M16 8h4l3 3v5h-7V8z" />
              <circle cx="5.5" cy="18.5" r="2.5" />
              <circle cx="18.5" cy="18.5" r="2.5" />
            </svg>
          </div>
          <h3>Envíos rápidos</h3>
         <p>Elige GLS Estándar (48/72 h) o GLS Premium (24/48 h).</p>
        </div>
        <div className="benefitCard">
          <div className="benefitIcon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
          </div>
          <h3>Compra segura</h3>
          <p>Pagos protegidos y encriptados en cada transacción.</p>
        </div>
        <div className="benefitCard">
          <div className="benefitIcon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
            </svg>
          </div>
          <h3>Devoluciones en 14 días</h3>
          <p>Dispones de 14 días para devolver tu compra, según las condiciones aplicables.</p>
        </div>
      </section>

      <Footer />

      {favoritesOpen && (
        <div
          onClick={() => setFavoritesOpen(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 2000,
            background: "rgba(20, 10, 30, 0.55)",
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
            padding: "16px",
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: "#fff",
              borderRadius: "20px",
              padding: "24px",
              width: "100%",
              maxWidth: "900px",
              maxHeight: "85vh",
              overflowY: "auto",
              color: "#30213c",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "20px" }}>
              <h2 style={{ margin: 0 }}>♡ Mis favoritos</h2>
              <button
                onClick={() => setFavoritesOpen(false)}
                aria-label="Cerrar favoritos"
                style={{
                  border: 0,
                  background: "#f3eafa",
                  borderRadius: "50%",
                  width: "40px",
                  height: "40px",
                  fontSize: "25px",
                  cursor: "pointer",
                }}
              >
                ×
              </button>
            </div>

            {favorites.length === 0 ? (
              <p>Aún no tienes prendas favoritas. ¡Explora la tienda y guarda las que te gusten!</p>
            ) : (
              <div className="productGrid">
               {[...products, ...dbProducts]
  .filter((product) => favorites.includes(product.id))
                  .map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isFavorite={true}
                      onAddToCart={(variant) => addToCart(product, variant)}
                      onToggleFavorite={() => toggleFavorite(product.id)}
                    />
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      <CartDrawer
        open={cartOpen}
        items={cart}
        onClose={() => setCartOpen(false)}
        onIncrease={increaseQty}
        onDecrease={decreaseQty}
        onRemove={removeFromCart}
        onCheckout={checkout}
      />

      {checkoutOpen && (
        <CheckoutForm
          data={customerData}
          subtotal={cartSubtotal}
          onChange={handleCustomerChange}
          onClose={() => setCheckoutOpen(false)}
          onSubmit={handleCheckoutSubmit}
        />
      )}

      <div className={`toast ${toast ? "show" : ""}`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
          <polyline points="22 4 12 14.01 9 11.01" />
        </svg>
        {toast}
      </div>

      <CookieBanner />
    </main>
  );
}
