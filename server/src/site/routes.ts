import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { db } from "../loja/schema.js";
import { getConfig, normDomain, storeByDomain } from "../loja/config.js";
import { avisarVendedor, fila } from "../loja/fila.js";
import { config } from "../config.js";
import { contacts, events, leads, stores, vehicleTitle } from "../db/repos.js";
import { getSettings } from "../db/settings.js";
import { publish } from "../util/bus.js";
import { log } from "../util/log.js";
import type { Store, Vehicle } from "../types.js";
import { catalogPage, homePage, kindPath, notFoundPage, okPage, vehiclePage, type Kind, type SiteCtx, type SiteVehicle } from "./render.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const assetsDir = [path.resolve(here, "../../assets/site"), path.resolve(here, "../../server/assets/site")].find((p) => fs.existsSync(p));

const RESERVED = ["/api", "/painel", "/uploads", "/site-assets", "/webhook", "/health", "/feed", "/media", "/loja/"];

/** Domínio próprio da loja: reescreve a URL para o site dela (o painel continua no domínio da ArranqueIA). */
export function rewriteForDomain(req: { headers: Record<string, any>; url?: string }): string {
  const url = req.url ?? "/";
  const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "");
  if (!host || RESERVED.some((p) => url.startsWith(p))) return url;
  const storeId = storeByDomain(host);
  if (!storeId) return url;
  const s = stores.get(storeId);
  return s ? `/loja/${s.slug}${url === "/" ? "" : url}` : url;
}

const slugify = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 70);
export const vehicleSlug = (v: Vehicle) => `${slugify(vehicleTitle(v))}--${encodeURIComponent(v.id)}`;
const idFromSlug = (slug: string) => decodeURIComponent(slug.split("--").pop() ?? "");

function kindOf(v: Vehicle, segmento: string): Kind {
  if (segmento === "bikes_eletricas") return "bike";
  if (segmento === "motos") return "moto";
  return /moto|scooter|trail|street|naked|custom|biz|cg |pop/i.test(`${v.carroceria ?? ""}`) ? "moto" : "carro";
}

function mapRow(r: any): Vehicle {
  const p = (s: string, fb: any) => {
    try {
      return s ? JSON.parse(s) : fb;
    } catch {
      return fb;
    }
  };
  return { ...r, opcionais: p(r.opcionais, []), destaques: p(r.destaques, []), fotos: p(r.fotos, []), videos: p(r.videos, []), ficha: p(r.ficha, {}), destaque: Boolean(r.destaque) };
}

function estoque(store: Store): SiteVehicle[] {
  const seg = getSettings(store.id).loja.segmento;
  const rows = db
    .prepare("SELECT * FROM vehicles WHERE store_id = ? AND status IN ('disponivel','reservado') AND COALESCE(preco_promocional, preco, 0) > 0 ORDER BY destaque DESC, updated_at DESC")
    .all(store.id) as any[];
  return rows.map((r) => {
    const v = mapRow(r);
    return { ...v, kind: kindOf(v, seg), slug: vehicleSlug(v) };
  });
}

function ctxFor(req: FastifyRequest, store: Store, items: SiteVehicle[]): SiteCtx {
  const s = getSettings(store.id);
  const site = getConfig(store.id, "site");
  const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "");
  const onOwnDomain = site.dominio && normDomain(host) === normDomain(site.dominio);
  const proto = String(req.headers["x-forwarded-proto"] ?? (req.protocol || "https"));
  const counts: Record<Kind, number> = { carro: 0, moto: 0, bike: 0 };
  for (const v of items) counts[v.kind]++;
  const order: Kind[] = ["carro", "moto", "bike"];
  let kinds = order.filter((k) => counts[k] > 0);
  if (!kinds.length) kinds = [s.loja.segmento === "motos" ? "moto" : s.loja.segmento === "bikes_eletricas" ? "bike" : "carro"];
  return {
    base: onOwnDomain ? "" : `/loja/${store.slug}`,
    origin: onOwnDomain ? `${proto}://${host}` : config.publicUrl,
    loja: { nome: s.loja.nome || store.nome, cidade: s.loja.cidade, endereco: s.loja.endereco, instagram: s.loja.instagram, telefone: s.loja.telefone, maps_url: s.loja.maps_url, segmento: s.loja.segmento },
    site,
    kinds,
    counts,
  };
}

const html = (reply: FastifyReply, body: string, code = 200) => reply.code(code).type("text/html; charset=utf-8").header("Cache-Control", "public, max-age=60").send(body);

function filtrar(items: SiteVehicle[], kind: Kind, q: Record<string, string>) {
  let out = items.filter((v) => v.kind === kind);
  if (q.marca) out = out.filter((v) => v.marca.toLowerCase() === q.marca.toLowerCase());
  if (q.q) {
    const t = q.q.toLowerCase();
    out = out.filter((v) => `${v.marca} ${v.modelo} ${v.versao ?? ""}`.toLowerCase().includes(t));
  }
  if (Number(q.anoMin)) out = out.filter((v) => (v.ano_modelo ?? v.ano_fab ?? 0) >= Number(q.anoMin));
  if (Number(q.precoMax)) out = out.filter((v) => (v.preco_promocional || v.preco || 0) <= Number(q.precoMax));
  if (q.kmMax !== undefined && q.kmMax !== "") out = out.filter((v) => (v.km ?? 0) <= Number(q.kmMax));
  if (q.combustivel) out = out.filter((v) => (v.combustivel ?? "").toLowerCase() === q.combustivel.toLowerCase());
  if (q.cambio) out = out.filter((v) => (v.cambio ?? "").toLowerCase() === q.cambio.toLowerCase());
  const pr = (v: Vehicle) => v.preco_promocional || v.preco || 0;
  if (q.ordem === "menor") out.sort((a, b) => pr(a) - pr(b));
  if (q.ordem === "maior") out.sort((a, b) => pr(b) - pr(a));
  if (q.ordem === "km") out.sort((a, b) => (a.km ?? 0) - (b.km ?? 0));
  if (q.ordem === "ano") out.sort((a, b) => (b.ano_modelo ?? 0) - (a.ano_modelo ?? 0));
  return out;
}
const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "pt-BR"));

// limite simples de envios do formulário por IP
const hits = new Map<string, number[]>();
function limitado(ip: string) {
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 5;
}

/** Recebe o contato do site: vira lead no funil e vai para o vendedor da vez. */
export async function leadDoSite(storeId: number, d: { nome: string; telefone: string; mensagem?: string; veiculo?: string; url?: string }) {
  let fone = d.telefone.replace(/\D/g, "");
  if (fone.length === 10 || fone.length === 11) fone = `55${fone}`;
  if (fone.length < 12 || fone.length > 13) throw new Error("Informe o WhatsApp com DDD.");
  const nome = d.nome.trim().slice(0, 80);
  const c = contacts.ensure(storeId, fone, nome, "whatsapp");
  if (!c.nome) contacts.update(c.id, { nome });
  contacts.update(c.id, { origem: c.origem || "site" });
  const v = d.veiculo ? (db.prepare("SELECT * FROM vehicles WHERE id = ? AND store_id = ?").get(d.veiculo, storeId) as any) : null;
  const lead = leads.get(c.id);
  if (lead) {
    const interesse = v ? [...new Set([...(lead.interesse ?? []), v.id])] : lead.interesse;
    leads.update(c.id, { interesse, interesse_texto: d.mensagem?.slice(0, 300) || lead.interesse_texto } as any);
  }
  const resumo = [v ? `Pediu contato sobre ${vehicleTitle(v)}` : "Pediu contato pelo site", d.mensagem ? `"${d.mensagem.slice(0, 200)}"` : null].filter(Boolean).join(" · ");
  events.add(storeId, c.id, "lead_site", { veiculo: v?.id ?? null, mensagem: d.mensagem ?? null, url: d.url ?? null });
  publish({ type: "lead", contactId: c.id });
  const res = fila.atribuir(storeId, c.id, "site", "lead_site", resumo);
  if (res.vendedor && res.nova) {
    const fila_cfg = getConfig(storeId, "fila");
    const texto = [
      `🌐 *Lead do site* — ${getSettings(storeId).loja.nome}`,
      `${nome} · +${fone}`,
      resumo,
      `Chamar no WhatsApp: https://wa.me/${fone}`,
      fila_cfg.ativa ? `Assuma em até ${fila_cfg.prazo_aceite_min} min: ${config.publicUrl}/painel/fila?assumir=${res.atribuicao.id}` : `Abrir: ${config.publicUrl}/painel/conversas/${c.id}`,
    ].join("\n");
    await avisarVendedor(res.atribuicao, res.vendedor, texto);
  }
  return { contact_id: c.id, vendedor: res.vendedor?.nome ?? null };
}

export function registerSite(app: FastifyInstance) {
  app.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string" }, (_req, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(body as string)));
  });

  app.get("/site-assets/:file", async (req, reply) => {
    const f = (req.params as any).file as string;
    if (!assetsDir || !/^[\w.-]+\.woff2$/.test(f) || !fs.existsSync(path.join(assetsDir, f))) return reply.code(404).send();
    return reply.type("font/woff2").header("Cache-Control", "public, max-age=31536000, immutable").send(fs.createReadStream(path.join(assetsDir, f)));
  });

  const load = (req: FastifyRequest, reply: FastifyReply) => {
    const store = stores.bySlug((req.params as any).slug);
    if (!store || !store.ativo) {
      html(reply, "<!doctype html><meta charset=utf-8><title>Loja não encontrada</title><p style='font:16px system-ui;padding:40px'>Loja não encontrada.</p>", 404);
      return null;
    }
    const site = getConfig(store.id, "site");
    const preview = (req.query as any)?.previa === "1";
    if (!site.ativo && !preview) {
      html(reply, `<!doctype html><meta charset=utf-8><title>${store.nome}</title><p style='font:16px system-ui;padding:40px'>O site da ${store.nome} está em manutenção.</p>`, 503);
      return null;
    }
    const items = estoque(store);
    return { store, items, ctx: ctxFor(req, store, items), preview };
  };

  const home = async (req: FastifyRequest, reply: FastifyReply) => {
    const l = load(req, reply);
    if (!l) return;
    const marcas = { carro: [], moto: [], bike: [] } as Record<Kind, string[]>;
    for (const k of l.ctx.kinds) marcas[k] = uniq(l.items.filter((v) => v.kind === k).map((v) => v.marca));
    const featured = [...l.items.filter((v) => v.destaque), ...l.items.filter((v) => !v.destaque)].slice(0, 8);
    return html(reply, homePage(l.ctx, featured, marcas, l.preview));
  };
  app.get("/loja/:slug", home);

  for (const k of ["carro", "moto", "bike"] as Kind[]) {
    app.get(`/loja/:slug/${kindPath[k]}`, async (req, reply) => {
      const l = load(req, reply);
      if (!l) return;
      const q = (req.query ?? {}) as Record<string, string>;
      const doTipo = l.items.filter((v) => v.kind === k);
      const out = filtrar(l.items, k, q);
      return html(
        reply,
        catalogPage(l.ctx, k, out, out.length, q, { marcas: uniq(doTipo.map((v) => v.marca)), combustiveis: uniq(doTipo.map((v) => v.combustivel)), cambios: uniq(doTipo.map((v) => v.cambio)) }, l.preview),
      );
    });
  }

  app.get("/loja/:slug/veiculo/:vslug", async (req, reply) => {
    const l = load(req, reply);
    if (!l) return;
    const id = idFromSlug((req.params as any).vslug);
    const v = l.items.find((x) => x.id === id);
    if (!v) return html(reply, notFoundPage(l.ctx), 404);
    const preco = v.preco_promocional || v.preco || 0;
    const related = l.items
      .filter((x) => x.id !== v.id && x.kind === v.kind)
      .sort((a, b) => Math.abs((a.preco_promocional || a.preco || 0) - preco) - Math.abs((b.preco_promocional || b.preco || 0) - preco))
      .slice(0, 4);
    return html(reply, vehiclePage(l.ctx, v, related, (req.query as any)?.enviado === "1", l.preview));
  });

  app.post("/loja/:slug/contato", async (req, reply) => {
    const l = load(req, reply);
    if (!l) return;
    const b = (req.body ?? {}) as Record<string, string>;
    const back = (req.headers.referer as string) || `${l.ctx.base}/`;
    if (b.empresa) return reply.redirect(`${l.ctx.base}/contato/ok`); // robô
    if (limitado(req.ip)) return html(reply, "<!doctype html><meta charset=utf-8><p style='font:16px system-ui;padding:40px'>Muitos envios seguidos. Tente de novo em alguns minutos.</p>", 429);
    if (!b.nome?.trim() || !b.telefone?.trim()) return reply.redirect(back);
    try {
      await leadDoSite(l.store.id, { nome: b.nome, telefone: b.telefone, mensagem: b.mensagem?.slice(0, 600), veiculo: b.veiculo, url: back });
    } catch (e) {
      log.warn("lead do site recusado", { err: (e as Error).message });
      return html(reply, `<!doctype html><meta charset=utf-8><p style='font:16px system-ui;padding:40px'>${(e as Error).message} <a href="${back}">Voltar</a></p>`, 400);
    }
    if (b.veiculo) {
      const v = l.items.find((x) => x.id === b.veiculo);
      if (v) return reply.redirect(`${l.ctx.base}/veiculo/${v.slug}?enviado=1`);
    }
    return reply.redirect(`${l.ctx.base}/contato/ok`);
  });
  app.get("/loja/:slug/contato/ok", async (req, reply) => {
    const l = load(req, reply);
    if (!l) return;
    return html(reply, okPage(l.ctx));
  });

  app.get("/loja/:slug/sitemap.xml", async (req, reply) => {
    const l = load(req, reply);
    if (!l) return;
    const u = (p: string) => `<url><loc>${l.ctx.origin}${l.ctx.base}${p}</loc></url>`;
    const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${u("/")}${l.ctx.kinds.map((k) => u(`/${kindPath[k]}`)).join("")}${l.items.map((v) => u(`/veiculo/${v.slug}`)).join("")}</urlset>`;
    return reply.type("application/xml").send(xml);
  });
  app.get("/loja/:slug/robots.txt", async (req, reply) => {
    const l = load(req, reply);
    if (!l) return;
    return reply.type("text/plain").send(`User-agent: *\nAllow: /\nSitemap: ${l.ctx.origin}${l.ctx.base}/sitemap.xml\n`);
  });
  app.get("/loja/:slug/*", async (req, reply) => {
    if (!(req.params as any)["*"]) return home(req, reply);
    const l = load(req, reply);
    if (!l) return;
    return html(reply, notFoundPage(l.ctx), 404);
  });

  // ───────── feeds para portais e catálogo da Meta ─────────
  const feedItems = (slug: string) => {
    const store = stores.bySlug(slug);
    if (!store) return null;
    const rows = db
      .prepare("SELECT * FROM vehicles WHERE store_id = ? AND status = 'disponivel' AND anunciar_portais = 1 AND COALESCE(preco_promocional, preco, 0) > 0 ORDER BY updated_at DESC")
      .all(store.id) as any[];
    const seg = getSettings(store.id).loja.segmento;
    const site = getConfig(store.id, "site");
    const origin = site.dominio ? `https://${normDomain(site.dominio)}` : config.publicUrl;
    const base = site.dominio ? "" : `/loja/${store.slug}`;
    return { store, seg, origin, base, items: rows.map((r) => ({ ...mapRow(r), placa: r.placa, chassi: r.chassi })) };
  };
  const abs = (u: string) => (u.startsWith("http") ? u : `${config.publicUrl}${u}`);
  const x = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

  app.get("/feed/:slug/estoque.xml", async (req, reply) => {
    const f = feedItems((req.params as any).slug);
    if (!f) return reply.code(404).send();
    const s = getSettings(f.store.id);
    const body = f.items
      .map(
        (v) => `<veiculo><codigo>${x(v.id)}</codigo><tipo>${kindOf(v, f.seg)}</tipo><marca>${x(v.marca)}</marca><modelo>${x(v.modelo)}</modelo><versao>${x(v.versao)}</versao>
<ano_fabricacao>${v.ano_fab ?? ""}</ano_fabricacao><ano_modelo>${v.ano_modelo ?? ""}</ano_modelo><km>${v.km ?? ""}</km><preco>${v.preco_promocional || v.preco}</preco>
<cambio>${x(v.cambio)}</cambio><combustivel>${x(v.combustivel)}</combustivel><cor>${x(v.cor)}</cor><portas>${v.portas ?? ""}</portas><carroceria>${x(v.carroceria)}</carroceria>
<final_placa>${x(v.final_placa ?? (v.placa ? String(v.placa).slice(-1) : ""))}</final_placa><descricao>${x(v.descricao)}</descricao>
<opcionais>${v.opcionais.map((o: string) => `<opcional>${x(o)}</opcional>`).join("")}</opcionais><fotos>${v.fotos.map((p: any) => `<foto>${x(abs(p.url))}</foto>`).join("")}</fotos>
<url>${x(`${f.origin}${f.base}/veiculo/${vehicleSlug(v)}`)}</url><atualizado_em>${x(v.updated_at)}</atualizado_em></veiculo>`,
      )
      .join("\n");
    return reply
      .type("application/xml; charset=utf-8")
      .header("Cache-Control", "public, max-age=300")
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<estoque loja="${x(s.loja.nome)}" gerado_em="${new Date().toISOString()}" total="${f.items.length}">\n${body}\n</estoque>`);
  });

  app.get("/feed/:slug/meta.csv", async (req, reply) => {
    const f = feedItems((req.params as any).slug);
    if (!f) return reply.code(404).send();
    const s = getSettings(f.store.id);
    const cols = ["vehicle_id", "title", "description", "url", "make", "model", "year", "mileage.value", "mileage.unit", "image[0].url", "image[1].url", "image[2].url", "transmission", "fuel_type", "exterior_color", "body_style", "state_of_vehicle", "price", "availability", "address.addr1", "address.city", "address.region", "address.country", "vin"];
    const q = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
    const trans = (c: string | null) => (!c ? "" : /auto|cvt|dupla/i.test(c) ? "AUTOMATIC" : "MANUAL");
    const fuel = (c: string | null) => (!c ? "" : /flex/i.test(c) ? "FLEX" : /diesel/i.test(c) ? "DIESEL" : /el[eé]tric/i.test(c) ? "ELECTRIC" : /h[ií]brid/i.test(c) ? "HYBRID" : /gasolina/i.test(c) ? "GASOLINE" : "OTHER");
    const cidade = s.loja.cidade.split(" - ");
    const lines = f.items.map((v) =>
      [
        v.id,
        vehicleTitle(v),
        v.descricao || vehicleTitle(v),
        `${f.origin}${f.base}/veiculo/${vehicleSlug(v)}`,
        v.marca,
        v.modelo,
        v.ano_modelo ?? v.ano_fab,
        v.km ?? 0,
        "KM",
        v.fotos[0] ? abs(v.fotos[0].url) : "",
        v.fotos[1] ? abs(v.fotos[1].url) : "",
        v.fotos[2] ? abs(v.fotos[2].url) : "",
        trans(v.cambio),
        fuel(v.combustivel),
        v.cor,
        v.carroceria,
        v.km === 0 ? "NEW" : "USED",
        `${(v.preco_promocional || v.preco)!.toFixed(2)} BRL`,
        "AVAILABLE",
        s.loja.endereco,
        cidade[0] ?? "",
        cidade[1] ?? "",
        "BR",
        (v as any).chassi ?? "",
      ]
        .map(q)
        .join(","),
    );
    return reply.type("text/csv; charset=utf-8").header("Cache-Control", "public, max-age=300").send([cols.join(","), ...lines].join("\n"));
  });
}
