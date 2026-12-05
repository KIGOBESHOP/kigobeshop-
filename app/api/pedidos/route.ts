import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function clients() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!url || !anon || !service || !adminEmail) throw new Error("Falta configurar el acceso al administrador.");
  return {
    adminEmail,
    auth: createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } }),
    db: createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } }),
  };
}

async function authorize(request: Request) {
  const { adminEmail, auth, db } = clients();
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return NextResponse.json({ error: "Debes iniciar sesión." }, { status: 401 });
  const { data, error } = await auth.auth.getUser(token);
  if (error || !data.user || data.user.email?.trim().toLowerCase() !== adminEmail) {
    return NextResponse.json({ error: "No tienes permiso para gestionar los pedidos." }, { status: 403 });
  }
  return { db };
}

export async function GET(request: Request) {
  try {
    const access = await authorize(request);
    if (access instanceof Response) return access;
    const { data: orders, error } = await access.db.from("orders").select("*").order("created_at", { ascending: false });
    if (error) {
      console.error("Error consultando pedidos:", error);
      return NextResponse.json({ error: "No se han podido cargar los pedidos." }, { status: 500 });
    }
    const ids = (orders ?? []).map((order) => order.id);
    let items: any[] = [];
    if (ids.length) {
      const result = await access.db.from("order_items").select("*").in("order_id", ids);
      if (result.error) {
        console.error("Error consultando productos de pedidos:", result.error);
        return NextResponse.json({ error: "No se han podido cargar los productos de los pedidos." }, { status: 500 });
      }
      items = result.data ?? [];
    }
    let couponReservations: any[] = [];

if (ids.length) {
  const result = await access.db
    .from("coupon_redemptions")
    .select("order_id, status, code")
    .in("order_id", ids);

  if (result.error) {
    console.error("Error consultando reservas de cupones:", result.error);
    return NextResponse.json(
      { error: "No se ha podido consultar el estado de los cupones." },
      { status: 500 }
    );
  }

  couponReservations = result.data ?? [];
}
    return NextResponse.json({
  orders: (orders ?? []).map((order) => {
    const redemption = couponReservations.find(
      (item) => item.order_id === order.id
    );

    return {
      ...order,
      items: items.filter((item) => item.order_id === order.id),
      coupon_reservation_status: redemption?.status ?? null,
    };
  }),
});
  } catch (error) {
    console.error("Error en la ruta de pedidos:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Ha ocurrido un error al consultar los pedidos." }, { status: 500 });
  }
}


export async function PATCH(request: Request) {
  try {
    const access = await authorize(request);
    if (access instanceof Response) return access;

    const body = await request.json();
    const orderId = body?.orderId;

    if (typeof orderId !== "string" || !orderId.trim()) {
      return NextResponse.json(
        { error: "El identificador del pedido no es válido." },
        { status: 400 }
      );
    }

    // Liberación manual del cupón GRACIA510.
    if (body?.action === "release-coupon") {
      const { data, error } = await access.db.rpc(
        "release_gracia510_manual",
        { p_order_id: orderId }
      );

      if (error) {
        console.error("Error liberando GRACIA510:", error);
        return NextResponse.json(
          { error: "No se ha podido liberar el cupón." },
          { status: 500 }
        );
      }

      if (data?.ok !== true) {
        const messages: Record<string, string> = {
          order_not_found: "No se encuentra el pedido.",
          order_not_pending: "El pedido ya no está pendiente de pago.",
          coupon_not_found: "Este pedido no tiene el cupón GRACIA510.",
          reservation_not_active: "La reserva ya no está activa.",
        };

        return NextResponse.json(
          {
            error: messages[data?.error] || "No se puede liberar este cupón.",
          },
          { status: 400 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: "Cupón GRACIA510 liberado correctamente.",
      });
    }

    // Mantener la función actual de recogidas en tienda.
    const status = body?.pickup_status;

    if (!["pending", "delivered"].includes(status)) {
      return NextResponse.json(
        { error: "Datos de actualización no válidos." },
        { status: 400 }
      );
    }

    const values = status === "delivered"
      ? {
          pickup_status: "delivered",
          delivered_at: new Date().toISOString(),
        }
      : {
          pickup_status: "pending",
          delivered_at: null,
        };

    const { data, error } = await access.db
      .from("orders")
      .update(values)
      .eq("id", orderId)
      .select("*")
      .single();

    if (error) {
      console.error("Error actualizando entrega:", error);
      return NextResponse.json(
        {
          error: "No se ha podido actualizar la entrega. Comprueba que las columnas pickup_status y delivered_at existan en Supabase.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({ order: data });

  } catch (error) {
    console.error("Error actualizando pedido:", error);
    return NextResponse.json(
      {
        error: error instanceof Error
          ? error.message
          : "Ha ocurrido un error al actualizar el pedido.",
      },
      { status: 500 }
    );
  }
}

