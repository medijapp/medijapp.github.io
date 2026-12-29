/* MédiJ · envoi des notifications (Edge Function « medij-push »)
   verify_jwt est désactivé : chaque action vérifie elle-même qui appelle. */
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const ADMIN = "3960f8a9-876c-4d1c-bbfc-0578bb80cf5c";
const SUJET = "https://medijapp.github.io";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const rep = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
type Ligne = { endpoint: string; p256dh: string; auth: string; titre: string; texte: string; url: string };

async function config() {
  const lire = async () => {
    const r = await db.from("medij_push_config").select("secret,cle_publique,cle_privee").eq("id", 1).single();
    if (r.error) throw r.error;
    return r.data;
  };
  let c = await lire();
  if (!c.cle_publique) {
    const k = webpush.generateVAPIDKeys();
    await db.from("medij_push_config").update({ cle_publique: k.publicKey, cle_privee: k.privateKey }).eq("id", 1).is("cle_publique", null);
    c = await lire();
  }
  return c;
}

async function envoyer(L: Ligne[], c: { cle_publique: string; cle_privee: string }) {
  let ok = 0;
  const morts: string[] = [];
  for (let i = 0; i < L.length; i += 20) {
    await Promise.all(L.slice(i, i + 20).map(async (x) => {
      try {
        const d = webpush.generateRequestDetails(
          { endpoint: x.endpoint, keys: { p256dh: x.p256dh, auth: x.auth } },
          JSON.stringify({ titre: x.titre, texte: x.texte, url: x.url }),
          { vapidDetails: { subject: SUJET, publicKey: c.cle_publique, privateKey: c.cle_privee }, TTL: 43200, urgency: "high" },
        );
        const h = { ...d.headers } as Record<string, string>;
        delete h["Content-Length"];
        const r = await fetch(d.endpoint, { method: "POST", headers: h, body: d.body, redirect: "error", signal: AbortSignal.timeout(10000) });
        await r.body?.cancel();
        if (r.ok) ok++;
        else if (r.status === 404 || r.status === 410) morts.push(x.endpoint);
        else console.error("push refusé", r.status, new URL(x.endpoint).host);
      } catch (e) {
        console.error("push en échec", (e as Error).message);
      }
    }));
  }
  if (morts.length) await db.from("medij_push").delete().in("endpoint", morts);
  return ok;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return rep({ erreur: "Méthode refusée" }, 405);
  try {
    const b = await req.json().catch(() => ({}));
    const c = await config();
    if (b.action === "cle") return rep({ cle: c.cle_publique });

    if (b.action === "cron" || b.action === "alerte") {
      if (req.headers.get("x-medij-secret") !== c.secret) return rep({ erreur: "Accès refusé" }, 403);
      if (b.action === "cron") {
        const r = await db.rpc("medij_push_a_envoyer");
        if (r.error) throw r.error;
        return rep({ envoyes: await envoyer(r.data as Ligne[], c) });
      }
      const a = await db.from("medij_push").select("endpoint,p256dh,auth").eq("user_id", ADMIN);
      if (a.error) throw a.error;
      return rep({ envoyes: await envoyer(a.data.map((x) => ({ ...x, titre: String(b.titre), texte: String(b.texte), url: String(b.url) })), c) });
    }

    const jeton = (req.headers.get("Authorization") || "").replace(/^Bearer /, "");
    const u = (await db.auth.getUser(jeton)).data.user;
    if (!u) return rep({ erreur: "Connecte-toi d'abord." }, 401);

    if (b.action === "test") {
      const a = await db.from("medij_push").select("endpoint,p256dh,auth").eq("user_id", u.id).eq("endpoint", String(b.endpoint || ""));
      if (a.error) throw a.error;
      return rep({ envoyes: await envoyer(a.data.map((x) => ({ ...x, titre: "MédiJ", texte: "Les notifications marchent sur cet appareil.", url: "./" })), c) });
    }

    if (u.id !== ADMIN) return rep({ erreur: "Accès refusé" }, 403);
    const acc = await db.from("medij_access").select("user_id").eq("statut", "accepte");
    if (acc.error) throw acc.error;
    const ids = new Set(acc.data.map((x) => x.user_id));
    const tous = await db.from("medij_push").select("user_id,endpoint,p256dh,auth").limit(5000);
    if (tous.error) throw tous.error;
    const cible = tous.data.filter((x) => ids.has(x.user_id));
    if (b.action === "stats") return rep({ personnes: new Set(cible.map((x) => x.user_id)).size, appareils: cible.length });
    if (b.action === "annonce") {
      const titre = String(b.titre || "").trim(), texte = String(b.texte || "").trim();
      if (!titre || !texte || titre.length > 80 || texte.length > 300) return rep({ erreur: "Écris un titre et un message plus court." }, 400);
      const n = await envoyer(cible.map((x) => ({ endpoint: x.endpoint, p256dh: x.p256dh, auth: x.auth, titre, texte, url: "./" })), c);
      await db.from("medij_annonces").insert({ titre, texte, envoyes: n });
      return rep({ envoyes: n });
    }
    return rep({ erreur: "Action inconnue" }, 400);
  } catch (e) {
    console.error((e as Error).message);
    return rep({ erreur: "Le service de notifications a un problème. Réessaie plus tard." }, 500);
  }
});
