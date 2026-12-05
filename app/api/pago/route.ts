import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { Resend } from "resend";
import {
  createHmac,
  createCipheriv,
  randomBytes,
} from "crypto";
export const runtime = "nodejs";


const CECA_REAL_URL =
  "https://pgw.ceca.es/tpvweb/tpv/compra.action";



function getCecaSignature(
  merchantId: string,
  acquirerBin: string,
  terminalId: string,
  operation: string,
  amount: string,
  urlOk: string,
  urlNok: string,
  encryptionKey: string
): string {
  const key = encryptionKey.trim();

  // CECA: decodificar la clave del comercio en Base64.
  const decodedKey = Buffer.from(key, "base64");

  if (decodedKey.length !== 24) {
    throw new Error(
      "La clave de CECA no se ha decodificado a 24 bytes."
    );
  }

  // Triple DES-CBC con IV de ceros y relleno manual con ceros.
  const operationBytes = Buffer.from(operation, "utf8");
  const paddingLength = (8 - (operationBytes.length % 8)) % 8;

  const paddedOperation = Buffer.concat([
    operationBytes,
    Buffer.alloc(paddingLength, 0),
  ]);

  const cipher = createCipheriv(
    "des-ede3-cbc",
    decodedKey,
    Buffer.alloc(8, 0)
  );

  cipher.setAutoPadding(false);

  const secretKc = Buffer.concat([
    cipher.update(paddedOperation),
    cipher.final(),
  ]);

  // CECA: clave + identificadores + operación + importe +
  // moneda + exponente + cifrado + URLs.
  const signingText =
    key +
    merchantId.trim() +
    acquirerBin.trim() +
    terminalId.trim() +
    operation.trim() +
    amount.trim() +
    "978" +
    "2" +
    "HMAC" +
    urlOk.trim() +
    urlNok.trim();

  return createHmac("sha256", secretKc)
    .update(signingText, "utf8")
    .digest("base64");
}

export async function POST(request: Request) {
  try {
    
const merchantId = process.env.CECA_REAL_MERCHANT_ID;
const acquirerBin = process.env.CECA_REAL_ACQUIRER_BIN;
const terminalId = process.env.CECA_REAL_TERMINAL_ID;
const encryptionKey = process.env.CECA_REAL_ENCRYPTION_KEY;

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    
    
const missing = [
  ["CECA_REAL_MERCHANT_ID", merchantId],
  ["CECA_REAL_ACQUIRER_BIN", acquirerBin],
  ["CECA_REAL_TERMINAL_ID", terminalId],
  ["CECA_REAL_ENCRYPTION_KEY", encryptionKey],
  ["NEXT_PUBLIC_SUPABASE_URL", supabaseUrl],
  ["SUPABASE_SERVICE_ROLE_KEY", supabaseKey],
]
  .filter(([, value]) => !value)
  .map(([name]) => name);



    if (missing.length > 0) {
      return NextResponse.json(
        {
          error: "Falta configurar el pago o la base de datos.",
          missing,
        },
        { status: 503 }
      );
    }

    const body = await request.json();
    const customer = body.customer;
const items = body.items;

const couponCode =
  typeof body.couponCode === "string"
    ? body.couponCode.trim().toUpperCase()
    : "";

    const shippingMethod = customer?.shippingMethod;

const isPickup = shippingMethod === "pickup";

if (
  !customer ||
  typeof customer.name !== "string" ||
  !customer.name.trim() ||
  typeof customer.email !== "string" ||
  !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim()) ||
  typeof customer.phone !== "string" ||
  !customer.phone.trim() ||
  !["standard", "premium", "pickup"].includes(shippingMethod) ||
  (
    !isPickup &&
    (
      typeof customer.address !== "string" ||
      !customer.address.trim() ||
      typeof customer.city !== "string" ||
      !customer.city.trim() ||
      typeof customer.postalCode !== "string" ||
      !customer.postalCode.trim()
    )
  )
) {
  return NextResponse.json(
    { error: "Los datos del cliente no son válidos." },
    { status: 400 }
  );
}

    if (
      !Array.isArray(items) ||
      items.length === 0 ||
      items.length > 50
    ) {
      return NextResponse.json(
        { error: "El carrito no es válido." },
        { status: 400 }
      );
    }

    const normalizedItems = items.map((item: any) => ({
      id: Number(item.productId),
      qty: Number(item.qty),
      selectedSize:
        typeof item.selectedSize === "string"
          ? item.selectedSize.slice(0, 50)
          : "",
      selectedColor:
        typeof item.selectedColor === "string"
          ? item.selectedColor.slice(0, 100)
          : "",
      selectedImage:
        typeof item.selectedImage === "string"
          ? item.selectedImage.slice(0, 2000)
          : "",
    }));

    if (
      normalizedItems.some(
        (item) =>
          !Number.isSafeInteger(item.id) ||
          item.id < 1000001 ||
          !Number.isSafeInteger(item.qty) ||
          item.qty < 1 ||
          item.qty > 20
      )
    ) {
      return NextResponse.json(
        { error: "Hay productos o cantidades no válidos." },
        { status: 400 }
      );
    }

    const dbIds = Array.from(
      new Set(normalizedItems.map((item) => item.id - 1000000))
    );

    const supabase = createClient(
      supabaseUrl!,
      supabaseKey!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const { data: products, error: productsError } = await supabase
      .from("products")
      .select("id, name, price, image")
      .in("id", dbIds);

    if (
      productsError ||
      !products ||
      products.length !== dbIds.length
    ) {
      console.error("Error verificando productos:", productsError);

      return NextResponse.json(
        { error: "No se han podido verificar los productos del carrito." },
        { status: 400 }
      );
    }

    const productById = new Map(
      products.map((product) => [Number(product.id), product])
    );

    let totalCents = 0;

    for (const item of normalizedItems) {
      const product = productById.get(item.id - 1000000);
      const price = Number(product?.price);

      if (!product || !Number.isFinite(price) || price <= 0) {
        return NextResponse.json(
          { error: "Hay un precio de producto no válido." },
          { status: 400 }
        );
      }

      totalCents += Math.round(price * 100) * item.qty;
    }

    if (
      !Number.isSafeInteger(totalCents) ||
      totalCents <= 0 ||
      totalCents > 999999999999
    ) {
      return NextResponse.json(
        { error: "El importe del pedido no es válido." },
        { status: 400 }
      );
    }

// Subtotal original de productos, sin transporte.
const subtotalCents = totalCents;

// Validar el código introducido.
if (couponCode && couponCode !== "GRACIA510") {
  return NextResponse.json(
    { error: "El código de descuento no es válido." },
    { status: 400 }
  );
}

// Comprobar que el cliente ya realizó una compra pagada.
if (couponCode === "GRACIA510") {
  const { data: previousOrder, error: previousOrderError } =
    await supabase
      .from("orders")
      .select("id")
      .ilike("customer_email", customer.email.trim())
      .eq("payment_status", "paid")
      .limit(1)
      .maybeSingle();

  if (previousOrderError) {
    console.error("Error comprobando compras anteriores:", previousOrderError);
    return NextResponse.json(
      { error: "No se ha podido comprobar si puedes utilizar el cupón." },
      { status: 500 }
    );
  }

  if (!previousOrder) {
    return NextResponse.json(
      { error: "GRACIA510 es válido para tu segunda compra. Primero debes completar una compra." },
      { status: 400 }
    );
  }
}

// Calcular el descuento del 10 % sobre los productos.
const discountCents =
  couponCode === "GRACIA510"
    ? Math.round(subtotalCents * 0.10)
    : 0;

// Subtotal después del descuento.
const discountedSubtotalCents = subtotalCents - discountCents;

// El envío gratuito se calcula sobre el subtotal ORIGINAL.
let shippingCostCents = 0;

if (shippingMethod === "standard") {
  shippingCostCents = subtotalCents >= 5000 ? 0 : 490;
} else if (shippingMethod === "premium") {
  shippingCostCents = 690;
} else if (shippingMethod === "pickup") {
  shippingCostCents = 0;
}

// Total final que recibirá CECA.
totalCents = discountedSubtotalCents + shippingCostCents;

    const amount = String(totalCents);
    
    const operation = Math.floor(100000000000 + Math.random() * 900000000000).toString();

    const urlOk = "https://www.kigobeshop.com/pago/ok";
    const urlNok = "https://www.kigobeshop.com/pago/error";

    // Calculamos la firma una sola vez, antes de crear el pedido.
    const signature = getCecaSignature(
      merchantId!,
      acquirerBin!,
      terminalId!,
      operation,
      amount,
      urlOk,
      urlNok,
      encryptionKey!
    );

    console.info("[CECA_DIAGNOSTICO]", {
  fecha: new Date().toISOString(),
  action: CECA_REAL_URL,
  MerchantID: merchantId,
  AcquirerBIN: acquirerBin,
  TerminalID: terminalId,
  Num_operacion: operation,
  Importe: amount,
  TipoMoneda: "978",
  Exponente: "2",
  URL_OK: urlOk,
  URL_NOK: urlNok,
  Cifrado: "HMAC",
  Pago_soportado: "SSL",
  Idioma: "1",
  longitudFirma: signature.length,
  firmaPresente: Boolean(signature),
  clavePresente: Boolean(encryptionKey),
});
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert({
        customer_name: customer.name.trim().slice(0, 150),
        customer_surname:
          typeof customer.surname === "string"
            ? customer.surname.trim().slice(0, 200)
            : "",
        customer_email: customer.email.trim().slice(0, 254),
        customer_phone: customer.phone.trim().slice(0, 50),
       customer_address: isPickup
  ? "Recogida en Kigobe 24h - Calle Granada, Plaza Primero de Mayo 27"
  : customer.address.trim().slice(0, 300),
customer_city: isPickup ? "Almería" : customer.city.trim().slice(0, 150),
customer_postal_code: isPickup ? "04008" : customer.postalCode.trim().slice(0, 20),
shipping_method: shippingMethod,
subtotal_cents: subtotalCents,
shipping_cost_cents: shippingCostCents,
total_cents: totalCents,
coupon_code: couponCode || null,
discount_cents: discountCents,
        currency: "EUR",
        payment_status: "pending",
        payment_reference: operation,
      })
      .select("id")
      .single();

    if (orderError || !order) {
      console.error("Error guardando pedido:", orderError);

      return NextResponse.json(
        { error: "No se ha podido guardar el pedido." },
        { status: 500 }
      );
    }

    const orderItems = normalizedItems.map((item) => {
      const product = productById.get(item.id - 1000000)!;

      return {
        order_id: order.id,
        product_id: Number(product.id),
        product_name: String(product.name),
        quantity: item.qty,
        unit_price_cents: Math.round(Number(product.price) * 100),
        selected_size: item.selectedSize || null,
        selected_color: item.selectedColor || null,
        selected_image: item.selectedImage || product.image || null,
      };
    });

    const { error: itemsError } = await supabase
      .from("order_items")
      .insert(orderItems);

    if (itemsError) {
      console.error("Error guardando líneas del pedido:", itemsError);

      await supabase.from("orders").delete().eq("id", order.id);

      return NextResponse.json(
        { error: "No se han podido guardar los productos del pedido." },
        { status: 500 }
      );
    }
// Reservar el cupón GRACIA510 para este pedido.
if (couponCode === "GRACIA510") {
  const { data: couponReservation, error: couponError } =
    await supabase.rpc("reserve_gracia510", {
      p_email: customer.email.trim(),
      p_order_id: order.id,
      p_discount_cents: discountCents,
    });

  if (couponError || couponReservation?.ok !== true) {
    console.error(
      "Error reservando GRACIA510:",
      couponError ?? couponReservation
    );

    await supabase
      .from("orders")
      .delete()
      .eq("id", order.id)
      .eq("payment_status", "pending");

    return NextResponse.json(
      {
        error: "No se ha podido reservar el cupón. No se ha iniciado el pago.",
      },
      { status: 400 }
    );
  }
}
    // Aviso por correo: pedido pendiente de confirmación del pago.
    const resendApiKey = process.env.RESEND_API_KEY;

    if (resendApiKey) {
      try {
        const resend = new Resend(resendApiKey);

        const productSummary = orderItems
          .map(
            (item) =>
              `${item.product_name} x ${item.quantity} — ${(
                item.unit_price_cents / 100
              ).toFixed(2)} €` +
              (item.selected_color ? ` | Color: ${item.selected_color}` : "") +
              (item.selected_size ? ` | Talla: ${item.selected_size}` : "")
          )
          .join("\n");

        const emailResult = await resend.emails.send({
          from: "KigobeShop <onboarding@resend.dev>",
          to: ["kigobeshop@gmail.com"],
          subject: `Nuevo pedido ${order.id} — pago pendiente`,
          text: [
            "Se ha registrado un nuevo pedido en KigobeShop.",
            "",
            `Pedido: ${order.id}`,
            `Cliente: ${customer.name} ${customer.surname ?? ""}`,
            `Correo: ${customer.email}`,
            `Teléfono: ${customer.phone}`,
           `Dirección: ${isPickup ? "Recogida en Kigobe 24h" : customer.address}`,
`Ciudad: ${isPickup ? "Almería" : customer.city}`,
`Código postal: ${isPickup ? "04008" : customer.postalCode}`,
`Método de envío: ${
  shippingMethod === "premium"
    ? "GLS Premium"
    : shippingMethod === "standard"
      ? "GLS Estándar"
      : "Recogida en Kigobe 24h"
}`,
`Subtotal productos: ${(subtotalCents / 100).toFixed(2)} €`,
`Coste envío: ${(shippingCostCents / 100).toFixed(2)} €`,
`Total: ${(totalCents / 100).toFixed(2)} €`,
            "Estado del pago: PENDIENTE DE CONFIRMACIÓN",
          ].join("\n"),
        });

        if (emailResult.error) {
          console.error("Error enviando aviso del pedido:", emailResult.error);
        }
      } catch (emailError) {
        console.error("Error en la notificación por correo:", emailError);
      }
    }

    return NextResponse.json({
     action: CECA_REAL_URL,
      fields: {
        MerchantID: merchantId!,
        AcquirerBIN: acquirerBin!,
        TerminalID: terminalId!,
        Num_operacion: operation,
        Importe: amount,
        TipoMoneda: "978",
        Exponente: "2",
        URL_OK: urlOk,
        URL_NOK: urlNok,
        Firma: signature,
        Cifrado: "HMAC",
        Pago_soportado: "SSL",
        Idioma: "1",
      },
    });
  } catch (error) {
    console.error("Error preparando pedido y pago CECA:", error);

    return NextResponse.json(
      {
        error:
          "No se ha podido preparar el pedido y el pago de pruebas.",
      },
      { status: 500 }
    );
  }
}
