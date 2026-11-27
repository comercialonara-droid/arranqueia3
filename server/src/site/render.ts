/**
 * Site automático da loja, no padrão do site da Salles Car: fundo escuro, tipografia Saira condensada
 * em itálico, preço em "placa" inclinada e a cor de destaque da loja. HTML renderizado no servidor (bom para o Google).
 */
import type { SiteConfig } from "../loja/config.js";
import type { Vehicle } from "../types.js";

export type Kind = "carro" | "moto" | "bike";
export interface SiteCtx {
  base: string; // "" no domínio próprio, "/loja/slug" no endereço da ArranqueIA
  origin: string;
  loja: { nome: string; cidade: string; endereco: string; instagram: string; telefone: string; maps_url: string; segmento: string };
  site: SiteConfig;
  kinds: Kind[];
  counts: Record<Kind, number>;
}
export type SiteVehicle = Vehicle & { placa?: string | null; kind: Kind; slug: string };

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const brl = (n: number | null | undefined) => (n ? n.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }) : "Consulte");
const ano = (v: Vehicle) => (v.ano_fab && v.ano_modelo && v.ano_fab !== v.ano_modelo ? `${v.ano_fab}/${v.ano_modelo}` : String(v.ano_modelo ?? v.ano_fab ?? ""));
const kmLabel = (v: Vehicle) => (v.km == null ? null : v.km === 0 ? "0 km" : `${v.km.toLocaleString("pt-BR")} km`);
export const kindPath: Record<Kind, string> = { carro: "carros", moto: "motos", bike: "bikes" };
export const kindLabel: Record<Kind, string> = { carro: "Carros", moto: "Motos", bike: "Bikes elétricas" };
const kindSing: Record<Kind, string> = { carro: "carro", moto: "moto", bike: "bike" };

export function waLink(num: string, msg: string) {
  const d = num.replace(/\D/g, "");
  if (!d) return null;
  return `https://wa.me/${d.length <= 11 ? `55${d}` : d}?text=${encodeURIComponent(msg)}`;
}
const precoDe = (v: Vehicle) => v.preco_promocional || v.preco;

const WA_SVG = `<svg viewBox="0 0 32 32" aria-hidden="true" fill="currentColor"><path d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.4.7 4.6 1.9 6.6L3 29l7-2.2c1.9 1 4 1.6 6.1 1.6 7 0 12.7-5.6 12.7-12.6S23 3 16 3zm0 23.1c-2 0-3.9-.6-5.5-1.6l-.4-.2-4.1 1.3 1.3-4-.3-.4c-1.1-1.7-1.7-3.6-1.7-5.6C5.3 9.8 10.1 5.1 16 5.1s10.7 4.7 10.7 10.5S21.9 26.1 16 26.1zm5.9-7.8c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.4-.5-2.6-1.6-1-.9-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.7l.5-.6c.2-.2.2-.4.3-.6.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.5c.2.2 2.4 3.6 5.8 5 .8.3 1.4.5 1.9.7.8.3 1.5.2 2.1.1.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4z"/></svg>`;
const IG_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1" fill="currentColor"/></svg>`;
const CHECK = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5L20 7"/></svg>`;

function css(cor: string) {
  return `
@font-face{font-family:Saira;font-weight:400;font-display:swap;src:url(/site-assets/saira-latin-400-normal.woff2) format("woff2")}
@font-face{font-family:Saira;font-weight:500;font-display:swap;src:url(/site-assets/saira-latin-500-normal.woff2) format("woff2")}
@font-face{font-family:Saira;font-weight:600;font-display:swap;src:url(/site-assets/saira-latin-600-normal.woff2) format("woff2")}
@font-face{font-family:Saira;font-weight:700;font-display:swap;src:url(/site-assets/saira-latin-700-normal.woff2) format("woff2")}
@font-face{font-family:"Saira Condensed";font-weight:700;font-display:swap;src:url(/site-assets/saira-condensed-latin-700-normal.woff2) format("woff2")}
@font-face{font-family:"Saira Condensed";font-weight:800;font-display:swap;src:url(/site-assets/saira-condensed-latin-800-normal.woff2) format("woff2")}
@font-face{font-family:"Saira Condensed";font-weight:900;font-display:swap;src:url(/site-assets/saira-condensed-latin-900-normal.woff2) format("woff2")}
:root{--gold:${cor};--bg:#070708;--card:#0f0f11;--line:rgba(255,255,255,.06);--z3:#d4d4d8;--z4:#a1a1aa;--z5:#71717a}
*{box-sizing:border-box;margin:0}html{color-scheme:dark;-webkit-text-size-adjust:100%}
body{background:var(--bg);color:#f4f4f5;font:16px/1.5 Saira,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
a{color:inherit;text-decoration:none}img{display:block;max-width:100%}
::selection{background:var(--gold);color:#000}:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.w{max-width:72rem;margin:0 auto;padding:0 20px}
.d{font-family:"Saira Condensed",Saira,sans-serif;font-style:italic;font-weight:900;letter-spacing:-.01em;color:#fff}
.plate{display:inline-block;background:var(--gold);color:#0a0a0a;transform:skewX(-9deg);border-radius:3px;padding:4px 12px}.plate>span{display:inline-block;transform:skewX(9deg)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:48px;padding:0 24px;border-radius:8px;font-weight:600;font-size:15px;border:1px solid transparent;cursor:pointer;font-family:inherit}
.btn svg{width:20px;height:20px}.btn-w{background:#fff;color:#000}.btn-w:hover{background:#e4e4e7}.btn-w svg{color:#128C4B}
.btn-o{border-color:rgba(255,255,255,.2);color:#fff;background:transparent}.btn-o:hover{border-color:rgba(255,255,255,.5)}
.btn-wa{background:#25D366;color:#000;height:56px;border-radius:12px;font-size:18px;font-weight:700;width:100%}.btn-wa:hover{filter:brightness(.95)}.btn-wa svg{width:24px;height:24px}
header.top{position:sticky;top:0;z-index:40;border-bottom:1px solid rgba(255,255,255,.05);background:rgba(7,7,8,.85);backdrop-filter:blur(12px)}
header.top .w{display:flex;height:64px;align-items:center;justify-content:space-between;gap:16px}
.brand{display:flex;align-items:center;gap:10px;font-family:"Saira Condensed";font-style:italic;font-weight:900;font-size:26px;line-height:1;color:#fff}.brand img{height:34px;width:auto}
nav.main{display:flex;gap:32px}nav.main a{font-size:15px;color:var(--z4)}nav.main a:hover,nav.main a[aria-current]{color:#fff}
.menu-btn{display:none;background:none;border:0;color:#d4d4d8;width:40px;height:40px}
@media(max-width:767px){nav.main{display:none}.menu-btn{display:grid;place-items:center}nav.main.open{display:flex;position:absolute;top:64px;left:0;right:0;flex-direction:column;gap:0;background:#070708;border-bottom:1px solid var(--line);padding:0 20px 16px}nav.main.open a{padding:14px 0;border-bottom:1px solid rgba(255,255,255,.05);font-size:18px;color:#e4e4e7}}
.hero{position:relative;isolation:isolate;overflow:hidden}
.hero>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 30%;opacity:.55;z-index:-2}
.hero:before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,rgba(7,7,8,.55) 0%,rgba(7,7,8,.75) 45%,#070708 100%)}
.hero.noimg:before{background:radial-gradient(70% 90% at 80% 0%,color-mix(in srgb,var(--gold) 18%,transparent),transparent 60%),linear-gradient(180deg,#0d0d10,#070708)}
.hero .w{padding-top:96px;padding-bottom:48px}.hero .k{font-size:15px;color:var(--z3)}
.hero h1{margin-top:16px;max-width:48rem;font-size:clamp(56px,9vw,92px);line-height:.88}
.hero p.l{margin-top:20px;max-width:36rem;font-size:18px;color:var(--z3)}.hero .ctas{margin-top:32px;display:flex;flex-wrap:wrap;gap:12px}
form.search{margin-top:48px;border:1px solid rgba(255,255,255,.1);background:rgba(13,13,15,.9);backdrop-filter:blur(8px);border-radius:16px;padding:20px}
.seg{display:inline-flex;background:rgba(255,255,255,.05);border-radius:8px;padding:4px;margin-bottom:16px}.seg a,.seg button{border:0;background:none;color:var(--z3);font:600 14px Saira;padding:8px 20px;border-radius:6px;cursor:pointer}
.seg [aria-checked=true],.seg [aria-current=page]{background:var(--gold);color:#000}
.fields{display:grid;gap:12px;grid-template-columns:1fr 1.2fr .8fr .9fr auto}
.f{height:48px;width:100%;border-radius:8px;border:1px solid rgba(255,255,255,.1);background:rgba(0,0,0,.4);padding:0 12px;color:#fff;font:15px Saira;outline:none}.f:focus{border-color:var(--gold)}
select.f option{background:#111}textarea.f{height:auto;padding:12px;resize:vertical}
@media(max-width:1023px){.fields{grid-template-columns:1fr 1fr}}@media(max-width:560px){.fields{grid-template-columns:1fr}.hero .w{padding-top:64px}}
.sec{padding-top:96px}.sec h2{font-size:clamp(48px,6vw,60px);line-height:1}.sec .sub{margin-top:12px;color:var(--z4)}
.cats{display:grid;gap:16px;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));padding-top:40px}
.cat{position:relative;isolation:isolate;overflow:hidden;min-height:260px;display:flex;flex-direction:column;justify-content:flex-end;border:1px solid var(--line);border-radius:16px;padding:24px}
.cat img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:-2;transition:transform .7s}.cat:hover img{transform:scale(1.05)}
.cat:before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(0deg,#000,rgba(0,0,0,.55) 50%,rgba(0,0,0,.05))}
.cat small{font-size:14px;color:var(--z3)}.cat b{font-size:60px;line-height:1}.cat span{margin-top:8px;max-width:20rem;font-size:15px;color:var(--z3)}
.grid{display:grid;gap:20px;grid-template-columns:repeat(4,1fr);margin-top:32px}.grid.g3{grid-template-columns:repeat(3,1fr)}
@media(max-width:1023px){.grid,.grid.g3{grid-template-columns:repeat(2,1fr)}}@media(max-width:600px){.grid,.grid.g3{grid-template-columns:1fr}}
.card{position:relative;overflow:hidden;display:flex;flex-direction:column;border-radius:12px;border:1px solid var(--line);background:var(--card);transition:border-color .2s}.card:hover{border-color:rgba(255,255,255,.15)}
.card>a.cover{position:absolute;inset:0;z-index:2}.card .ph{position:relative;aspect-ratio:4/3;overflow:hidden;background:#18181b}
.card .ph img{width:100%;height:100%;object-fit:cover;transition:transform .5s}.card:hover .ph img{transform:scale(1.03)}
.badges{position:absolute;left:12px;top:12px;display:flex;gap:6px}.badges span{border-radius:4px;padding:4px 8px;font-size:11px;font-weight:600;background:rgba(0,0,0,.7);color:#fff}.badges .res{background:#fff;color:#000}.badges .zero{background:var(--gold);color:#000;font-weight:700}
.card .bd{padding:20px;flex:1;display:flex;flex-direction:column}.card .mk{font-size:13px;color:var(--z5)}.card h3{font-size:26px;line-height:1.02;font-weight:800}.card .ver{margin-top:4px;font-size:14px;color:var(--z4);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.specs{margin:16px 0 20px;display:flex;flex-wrap:wrap;gap:4px 12px;list-style:none;padding:0;font-size:13px;color:var(--z4)}.specs li+li:before{content:"/";margin-right:12px;color:#3f3f46}
.card .ft{margin-top:auto;padding-top:16px;display:flex;align-items:flex-end;justify-content:space-between;border-top:1px solid var(--line)}.card .ft .plate span{font:italic 900 22px "Saira Condensed"}.card .ft small{font-size:13px;font-weight:500;color:var(--z3)}
.noph{width:100%;height:100%;display:grid;place-items:center;background:radial-gradient(circle at 50% 40%,#1d1d21,#0f0f11);font:italic 900 22px "Saira Condensed";color:#3f3f46}
.conds{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;overflow:hidden;border:1px solid var(--line);border-radius:16px;background:var(--line)}.conds>div{background:#0b0b0d;padding:28px}
.conds b{display:block;font:italic 800 30px/1.05 "Saira Condensed";color:var(--gold)}.conds p{margin-top:8px;font-size:15px;color:var(--z4);line-height:1.6}@media(max-width:767px){.conds{grid-template-columns:1fr}}
.deps{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:32px}@media(max-width:900px){.deps{grid-template-columns:1fr}}
.deps figure{border:1px solid var(--line);background:var(--card);border-radius:12px;padding:24px}.deps blockquote{color:#e4e4e7;line-height:1.6}.deps figcaption{margin-top:16px;font-size:14px;color:var(--z5)}
.onde{display:grid;grid-template-columns:1fr 1.3fr;gap:24px;align-items:stretch}@media(max-width:767px){.onde{grid-template-columns:1fr}}
.onde iframe{min-height:320px;width:100%;border:1px solid var(--line);border-radius:16px;filter:grayscale(1) invert(.9) hue-rotate(180deg)}
.lead-form{border:1px solid var(--line);background:var(--card);border-radius:16px;padding:24px;display:grid;gap:12px}.lead-form h3{font:italic 800 28px "Saira Condensed";color:#fff}.lead-form p{color:var(--z4);font-size:14px}
.ok{border:1px solid color-mix(in srgb,var(--gold) 40%,transparent);background:color-mix(in srgb,var(--gold) 10%,transparent);border-radius:12px;padding:16px;color:#fff}
footer.ft{margin-top:96px;border-top:1px solid rgba(255,255,255,.05);background:#050506}footer.ft .cols{display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:48px;padding:64px 20px}
footer.ft h2{font:700 18px "Saira Condensed";color:#fff}footer.ft ul{list-style:none;padding:0;margin-top:16px;display:grid;gap:10px;font-size:15px;color:var(--z4)}footer.ft a:hover{color:#fff}
footer.ft .ico{display:inline-flex;align-items:center;gap:8px}footer.ft .ico svg{width:16px;height:16px}footer.ft .wa svg{color:#25D366}
footer.ft .bot{border-top:1px solid rgba(255,255,255,.05)}footer.ft .bot .w{display:flex;justify-content:space-between;gap:8px;padding-top:24px;padding-bottom:24px;font-size:12px;color:var(--z5);flex-wrap:wrap}
@media(max-width:767px){footer.ft .cols{grid-template-columns:1fr;gap:32px}}
.float{position:fixed;right:20px;bottom:20px;z-index:50;width:56px;height:56px;border-radius:50%;background:#25D366;color:#000;display:grid;place-items:center;box-shadow:0 10px 30px rgba(0,0,0,.4)}.float svg{width:30px;height:30px}
.crumb{font-size:14px;color:var(--z5)}.crumb a:hover{color:#fff}.crumb span{color:var(--z3)}
.det{display:grid;grid-template-columns:1.45fr 1fr;gap:40px;margin-top:24px}@media(max-width:1023px){.det{grid-template-columns:1fr}}
.gal .main{position:relative;aspect-ratio:4/3;overflow:hidden;border-radius:12px;background:#18181b}.gal .main img{width:100%;height:100%;object-fit:cover}
.gal .nav{position:absolute;top:50%;transform:translateY(-50%);width:44px;height:44px;border-radius:50%;border:0;background:rgba(0,0,0,.6);color:#fff;font-size:22px;cursor:pointer}.gal .prev{left:12px}.gal .next{right:12px}
.gal .cnt{position:absolute;right:12px;bottom:12px;background:rgba(0,0,0,.7);border-radius:4px;padding:4px 10px;font-size:12px}
.thumbs{margin-top:12px;display:grid;grid-template-columns:repeat(6,1fr);gap:8px}.thumbs button{padding:0;border:2px solid transparent;border-radius:6px;overflow:hidden;aspect-ratio:4/3;cursor:pointer;opacity:.6;background:none}.thumbs button[aria-current=true]{border-color:var(--gold);opacity:1}.thumbs img{width:100%;height:100%;object-fit:cover}
dl.sp{margin-top:32px;display:grid;grid-template-columns:1fr 1fr;gap:1px;overflow:hidden;border:1px solid var(--line);border-radius:12px;background:var(--line)}dl.sp div{background:var(--card);padding:16px}dl.sp dt{font-size:13px;color:var(--z5)}dl.sp dd{margin-top:2px;font-weight:600;color:#fff}
ul.ops{list-style:none;padding:0;margin-top:16px;display:grid;grid-template-columns:1fr 1fr;gap:8px}ul.ops li{display:flex;gap:8px;font-size:15px;color:var(--z3)}ul.ops svg{width:16px;height:16px;flex:none;margin-top:3px;color:var(--gold)}@media(max-width:600px){ul.ops{grid-template-columns:1fr}}
.filters{display:grid;gap:12px;grid-template-columns:repeat(6,1fr)}@media(max-width:1023px){.filters{grid-template-columns:repeat(2,1fr)}}
.sortbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:24px;color:var(--z4);font-size:14px}
.empty{margin-top:24px;border:1px dashed rgba(255,255,255,.1);border-radius:12px;padding:40px;text-align:center}
.demo{background:var(--gold);color:#000;text-align:center;font-size:13px;font-weight:600;padding:6px 12px}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
`;
}

export function layout(ctx: SiteCtx, opts: { title: string; description: string; path: string; body: string; jsonLd?: unknown; image?: string | null; current?: string; preview?: boolean }) {
  const { site, loja, base } = ctx;
  const nav = [
    { href: `${base}/`, label: "Início", id: "home" },
    ...ctx.kinds.map((k) => ({ href: `${base}/${kindPath[k]}`, label: kindLabel[k], id: k })),
    { href: `${base}/#contato`, label: "Contato", id: "contato" },
  ];
  const wa = waLink(site.whatsapp || loja.telefone, `Olá! Vim pelo site da ${loja.nome}.`);
  const url = `${ctx.origin}${base}${opts.path}`;
  const img = opts.image ? (opts.image.startsWith("http") ? opts.image : `${ctx.origin}${opts.image}`) : null;
  const brandMark = site.logo_url ? `<img src="${esc(site.logo_url)}" alt="${esc(loja.nome)}">` : esc(loja.nome);
  const pixel = site.meta_pixel_id
    ? `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${esc(site.meta_pixel_id)}');fbq('track','PageView');</script>`
    : "";
  return `<!doctype html><html lang="pt-BR" class="dark"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(opts.title)}</title><meta name="description" content="${esc(opts.description)}"><link rel="canonical" href="${esc(url)}">
<meta name="theme-color" content="#070708"><meta property="og:type" content="website"><meta property="og:locale" content="pt_BR"><meta property="og:site_name" content="${esc(loja.nome)}">
<meta property="og:title" content="${esc(opts.title)}"><meta property="og:description" content="${esc(opts.description)}"><meta property="og:url" content="${esc(url)}">${img ? `<meta property="og:image" content="${esc(img)}">` : ""}
${site.logo_url ? `<link rel="icon" href="${esc(site.logo_url)}">` : ""}
<link rel="preload" href="/site-assets/saira-condensed-latin-900-normal.woff2" as="font" type="font/woff2" crossorigin>
<style>${css(site.cor_destaque || "#f5c400")}</style>${opts.jsonLd ? `<script type="application/ld+json">${JSON.stringify(opts.jsonLd).replace(/</g, "\\u003c")}</script>` : ""}${pixel}</head><body>
${opts.preview ? `<div class="demo">Prévia do site · é assim que o cliente vê a sua loja</div>` : ""}
<header class="top"><div class="w"><a class="brand" href="${base}/">${brandMark}</a>
<button class="menu-btn" aria-label="Abrir menu" aria-expanded="false" onclick="var n=document.getElementById('nav');n.classList.toggle('open');this.setAttribute('aria-expanded',n.classList.contains('open'))"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
<nav class="main" id="nav" aria-label="Principal">${nav.map((n) => `<a href="${n.href}"${opts.current === n.id ? ' aria-current="page"' : ""}>${n.label}</a>`).join("")}</nav></div></header>
<main>${opts.body}</main>
${footer(ctx)}
${wa ? `<a class="float" href="${esc(wa)}" target="_blank" rel="noopener" aria-label="Falar no WhatsApp">${WA_SVG}</a>` : ""}
</body></html>`;
}

function footer(ctx: SiteCtx) {
  const { site, loja, base } = ctx;
  const wa = waLink(site.whatsapp || loja.telefone, `Olá! Vim pelo site da ${loja.nome}.`);
  const ig = loja.instagram.replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/$/, "");
  const fone = (site.whatsapp || loja.telefone).replace(/\D/g, "");
  const foneFmt = fone.length >= 10 ? fone.replace(/^55/, "").replace(/(\d{2})(\d{4,5})(\d{4})/, "($1) $2-$3") : fone;
  return `<footer class="ft" id="contato"><div class="w cols" style="padding-left:20px;padding-right:20px">
<div><a class="brand" href="${base}/">${site.logo_url ? `<img src="${esc(site.logo_url)}" alt="${esc(loja.nome)}" style="height:40px">` : esc(loja.nome)}</a>
<p style="margin-top:20px;max-width:24rem;font-size:15px;line-height:1.65;color:var(--z4)">${esc(site.sobre || `${loja.nome}: veículos selecionados${loja.cidade ? ` em ${loja.cidade}` : ""}, com procedência e atendimento de verdade.`)}</p></div>
<div><h2>Navegação</h2><ul><li><a href="${base}/">Início</a></li>${ctx.kinds.map((k) => `<li><a href="${base}/${kindPath[k]}">${kindLabel[k]} à venda</a></li>`).join("")}</ul></div>
<div><h2>Fale com a loja</h2><ul>
${wa ? `<li><a class="ico wa" href="${esc(wa)}" target="_blank" rel="noopener">${WA_SVG}${esc(foneFmt)}</a></li>` : ""}
${site.telefones ? `<li>${esc(site.telefones)}</li>` : ""}
${ig ? `<li><a class="ico" href="https://instagram.com/${esc(ig)}" target="_blank" rel="noopener">${IG_SVG}@${esc(ig)}</a></li>` : ""}
${loja.endereco ? `<li style="line-height:1.6">${esc(loja.endereco)}</li>` : ""}</ul></div></div>
<div class="bot"><div class="w"><span>© ${new Date().getFullYear()} ${esc(loja.nome)}. Todos os direitos reservados.${site.cnpj ? ` CNPJ ${esc(site.cnpj)}.` : ""}</span><span>Site e sistema por ArranqueIA</span></div></div></footer>`;
}

export function card(ctx: SiteCtx, v: SiteVehicle, opts: { showKind?: boolean; eager?: boolean } = {}) {
  const cover = v.fotos?.[0]?.url;
  const specs = [ano(v), kmLabel(v), v.cambio, v.combustivel].filter(Boolean) as string[];
  const preco = ctx.site.mostrar_precos ? brl(precoDe(v)) : "Consulte";
  return `<article class="card"><a class="cover" href="${ctx.base}/veiculo/${esc(v.slug)}" aria-label="Ver detalhes: ${esc(`${v.marca} ${v.modelo} ${ano(v)}`)}"></a>
<div class="ph">${cover ? `<img src="${esc(cover)}" alt="${esc(`${v.marca} ${v.modelo} ${v.versao ?? ""}`)}" ${opts.eager ? "" : 'loading="lazy"'}>` : `<div class="noph">${esc(ctx.loja.nome)}</div>`}
<div class="badges">${opts.showKind ? `<span>${kindLabel[v.kind].replace("Bikes elétricas", "Bike")}</span>` : ""}${v.status === "reservado" ? '<span class="res">Reservado</span>' : ""}${v.km === 0 ? '<span class="zero">0 km</span>' : ""}</div></div>
<div class="bd"><p class="mk">${esc(v.marca)}</p><h3 class="d">${esc(v.modelo)}</h3>${v.versao ? `<p class="ver">${esc(v.versao)}</p>` : ""}
<ul class="specs">${[...new Set(specs)].slice(0, 4).map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
<div class="ft"><span class="plate"><span>${preco}</span></span><small>Ver detalhes</small></div></div></article>`;
}

export function homePage(ctx: SiteCtx, featured: SiteVehicle[], marcas: Record<Kind, string[]>, preview = false) {
  const { site, loja, base } = ctx;
  const wa = waLink(site.whatsapp || loja.telefone, `Olá! Vim pelo site da ${loja.nome} e quero ajuda para encontrar meu próximo veículo.`);
  const firstKind = ctx.kinds[0] ?? "carro";
  const mapQ = encodeURIComponent(loja.endereco || `${loja.nome} ${loja.cidade}`);
  const precos: Record<Kind, number[]> = { carro: [50000, 60000, 80000, 100000, 120000, 150000], moto: [15000, 20000, 25000, 30000, 40000], bike: [5000, 8000, 10000, 15000, 20000] };
  const catImg = (k: Kind) => featured.find((v) => v.kind === k && v.fotos?.[0])?.fotos[0].url;
  const descK: Record<Kind, string> = { carro: "Seminovos revisados, de hatch a SUV e utilitário.", moto: "Motos revisadas e 0 km a pronta entrega.", bike: "Bikes elétricas com garantia e assistência." };
  const body = `
<section class="hero${site.hero_url ? "" : " noimg"}">${site.hero_url ? `<img src="${esc(site.hero_url)}" alt="" fetchpriority="high">` : ""}
<div class="w"><p class="k">${esc(site.chamada_topo)}${loja.cidade ? ` em ${esc(loja.cidade.replace(/ - [A-Z]{2}$/, ""))}` : ""}</p>
<h1 class="d">${esc(site.titulo)}</h1><p class="l">${esc(site.subtitulo)}</p>
<div class="ctas">${wa ? `<a class="btn btn-w" href="${esc(wa)}" target="_blank" rel="noopener">${WA_SVG}Falar no WhatsApp</a>` : ""}<a class="btn btn-o" href="${base}/${kindPath[firstKind]}">Ver estoque</a></div>
<form class="search" action="${base}/${kindPath[firstKind]}" method="get" aria-label="Buscar no estoque" onsubmit="this.action='${base}/'+(this.dataset.k||'${kindPath[firstKind]}')">
${ctx.kinds.length > 1 ? `<div class="seg" role="radiogroup" aria-label="Categoria">${ctx.kinds.map((k, i) => `<button type="button" role="radio" aria-checked="${i === 0}" onclick="var f=this.form;f.dataset.k='${kindPath[k]}';f.querySelectorAll('[role=radio]').forEach(b=>b.setAttribute('aria-checked',b===this));f.querySelectorAll('[data-kind]').forEach(s=>{s.hidden=s.dataset.kind!=='${k}';s.disabled=s.hidden})">${kindLabel[k]}</button>`).join("")}</div>` : ""}
<div class="fields">
${ctx.kinds.map((k, i) => `<select class="f" name="marca" data-kind="${k}" aria-label="Marca"${i ? " hidden disabled" : ""}><option value="">Todas as marcas</option>${marcas[k].map((m) => `<option>${esc(m)}</option>`).join("")}</select>`).join("")}
<input class="f" name="q" placeholder="Modelo, ex.: ${firstKind === "moto" ? "CG 160" : firstKind === "bike" ? "V29" : "Corolla"}" aria-label="Modelo">
<select class="f" name="anoMin" aria-label="Ano a partir de"><option value="">Ano a partir de</option>${[2026, 2025, 2024, 2023, 2022, 2020, 2018, 2015, 2010].map((a) => `<option>${a}</option>`).join("")}</select>
${ctx.kinds.map((k, i) => `<select class="f" name="precoMax" data-kind="${k}" aria-label="Preço até"${i ? " hidden disabled" : ""}><option value="">Preço até</option>${precos[k].map((p) => `<option value="${p}">R$ ${p.toLocaleString("pt-BR")}</option>`).join("")}</select>`).join("")}
<button class="btn btn-w" type="submit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:#000"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>Buscar</button></div></form></div></section>

${ctx.kinds.length ? `<section class="w" aria-label="Categorias"><div class="cats">${ctx.kinds
    .map((k) => {
      const im = catImg(k);
      return `<a class="cat" href="${base}/${kindPath[k]}">${im ? `<img src="${esc(im)}" alt="" loading="lazy">` : ""}<small>${ctx.counts[k]} ${ctx.counts[k] === 1 ? "disponível" : "disponíveis"}</small><b class="d">${kindLabel[k]}</b><span>${descK[k]}</span></a>`;
    })
    .join("")}</div></section>` : ""}

${featured.length ? `<section class="w sec" aria-labelledby="destaques"><h2 id="destaques" class="d">Em destaque</h2><p class="sub">Uma seleção do estoque desta semana.</p>
<div class="grid">${featured.slice(0, 8).map((v, i) => card(ctx, v, { showKind: ctx.kinds.length > 1, eager: i < 4 })).join("")}</div>
<div style="margin-top:32px;display:flex;flex-wrap:wrap;gap:12px">${ctx.kinds.map((k) => `<a class="btn btn-o" style="height:44px" href="${base}/${kindPath[k]}">Todos os ${kindLabel[k].toLowerCase()}</a>`).join("")}</div></section>` : ""}

${site.condicoes.length ? `<section class="w sec" aria-label="Condições"><div class="conds">${site.condicoes.map((c) => `<div><b>${esc(c.titulo)}</b><p>${esc(c.texto)}</p></div>`).join("")}</div></section>` : ""}

${site.depoimentos.length ? `<section class="w sec" aria-labelledby="clientes"><h2 id="clientes" class="d">Clientes que confiam</h2><p class="sub">O que os clientes falam da loja.</p>
<div class="deps">${site.depoimentos.slice(0, 6).map((t) => `<figure><blockquote>“${esc(t.texto)}”</blockquote><figcaption>${esc(t.autor)}${t.handle ? ` · @${esc(t.handle.replace(/^@/, ""))}` : ""}</figcaption></figure>`).join("")}</div></section>` : ""}

<section class="w sec" aria-labelledby="onde"><div class="onde"><div style="display:flex;flex-direction:column;justify-content:center">
<h2 id="onde" class="d">Onde estamos</h2>${loja.endereco ? `<p style="margin-top:16px;font-size:18px;color:var(--z3)">${esc(loja.endereco)}</p>` : ""}
${site.telefones ? `<p style="margin-top:16px;color:var(--z3)">${esc(site.telefones)}</p>` : ""}
${leadForm(ctx, null, preview)}</div>
<iframe title="Mapa da ${esc(loja.nome)}" src="https://www.google.com/maps?q=${mapQ}&output=embed" loading="lazy"></iframe></div></section>`;
  return layout(ctx, {
    title: `${loja.nome} · ${ctx.kinds.map((k) => kindLabel[k].toLowerCase()).join(" e ") || "veículos"}${loja.cidade ? ` em ${loja.cidade.replace(/ - [A-Z]{2}$/, "")}` : ""}`,
    description: site.subtitulo,
    path: "/",
    current: "home",
    image: site.hero_url || featured[0]?.fotos?.[0]?.url,
    body,
    preview,
    jsonLd: { "@context": "https://schema.org", "@type": "AutoDealer", name: loja.nome, address: loja.endereco || undefined, telephone: site.telefones || undefined, url: `${ctx.origin}${base}/` },
  });
}

export function leadForm(ctx: SiteCtx, v: SiteVehicle | null, preview = false) {
  return `<form class="lead-form" method="post" action="${ctx.base}/contato" style="margin-top:24px">
<h3>${v ? "Quero este veículo" : "Fale com um vendedor"}</h3><p>Deixe seu contato: o vendedor da vez chama você no WhatsApp.</p>
${v ? `<input type="hidden" name="veiculo" value="${esc(v.id)}">` : ""}<input type="text" name="empresa" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
<label class="sr" style="display:grid;gap:6px;font-size:13px;color:var(--z4)">Seu nome<input class="f" name="nome" required maxlength="80" autocomplete="name"></label>
<label style="display:grid;gap:6px;font-size:13px;color:var(--z4)">WhatsApp com DDD<input class="f" name="telefone" required inputmode="tel" maxlength="20" autocomplete="tel" placeholder="(21) 99999-9999"></label>
<label style="display:grid;gap:6px;font-size:13px;color:var(--z4)">Mensagem (opcional)<textarea class="f" name="mensagem" rows="2" maxlength="600" placeholder="${v ? "Tenho um carro para dar na troca…" : "Procuro um SUV até R$ 90 mil…"}"></textarea></label>
<button class="btn btn-w" type="submit"${preview ? ' disabled title="Na prévia o formulário não envia"' : ""}>Enviar</button></form>`;
}

export function catalogPage(ctx: SiteCtx, kind: Kind, items: SiteVehicle[], total: number, f: Record<string, string>, facets: { marcas: string[]; combustiveis: string[]; cambios: string[] }, preview = false) {
  const base = ctx.base;
  const sel = (name: string, label: string, opts: (string | [string, string])[]) =>
    `<select class="f" name="${name}" aria-label="${label}" onchange="this.form.submit()"><option value="">${label}</option>${opts
      .map((o) => {
        const [v, l] = Array.isArray(o) ? o : [o, o];
        return `<option value="${esc(v)}"${f[name] === v ? " selected" : ""}>${esc(l)}</option>`;
      })
      .join("")}</select>`;
  const precos = kind === "carro" ? [50000, 60000, 80000, 100000, 120000, 150000, 200000] : kind === "moto" ? [15000, 20000, 25000, 30000, 40000] : [5000, 8000, 10000, 15000, 20000];
  const body = `<div class="w" style="padding-top:40px">
${ctx.kinds.length > 1 ? `<nav class="seg" aria-label="Categorias">${ctx.kinds.map((k) => `<a href="${base}/${kindPath[k]}"${k === kind ? ' aria-current="page"' : ""}>${kindLabel[k]}</a>`).join("")}</nav>` : ""}
<h1 class="d" style="font-size:clamp(56px,8vw,72px);line-height:.9;margin-top:${ctx.kinds.length > 1 ? 8 : 0}px">${kindLabel[kind]} à venda</h1>
<p style="margin-top:12px;max-width:42rem;color:var(--z4)">Filtre por marca, ano, preço${kind === "carro" ? ", combustível e câmbio" : ""}. Não achou? Fale com a loja: a gente procura para você.</p>
<form method="get" style="margin-top:32px"><div class="filters">
${sel("marca", "Marca", facets.marcas)}
<input class="f" name="q" value="${esc(f.q ?? "")}" placeholder="Modelo" aria-label="Modelo">
${sel("anoMin", "Ano a partir de", ["2026", "2025", "2024", "2023", "2022", "2020", "2018", "2015", "2010"])}
${sel("precoMax", "Preço até", precos.map((p) => [String(p), `R$ ${p.toLocaleString("pt-BR")}`] as [string, string]))}
${kind === "carro" ? sel("combustivel", "Combustível", facets.combustiveis) : sel("kmMax", "Km até", [["0", "0 km"], ["20000", "20 mil km"], ["50000", "50 mil km"], ["100000", "100 mil km"]])}
${kind === "carro" ? sel("cambio", "Câmbio", facets.cambios) : `<button class="btn btn-w" style="height:48px">Filtrar</button>`}
</div>
<div class="sortbar"><span>${total} ${total === 1 ? "veículo" : "veículos"}</span>${sel("ordem", "Mais recentes", [["menor", "Menor preço"], ["maior", "Maior preço"], ["km", "Menor km"], ["ano", "Mais novos"]])}</div></form>
${items.length ? `<div class="grid g3" style="margin-top:24px">${items.map((v, i) => card(ctx, v, { eager: i < 3 })).join("")}</div>` : `<div class="empty"><p class="d" style="font-size:30px;font-weight:800">Nenhum resultado com esses filtros</p><p style="margin-top:8px;color:var(--z4)">Tente ampliar a faixa de preço ou de ano.</p><a class="btn btn-w" style="margin-top:20px;height:44px" href="${base}/${kindPath[kind]}">Ver todo o estoque</a></div>`}
</div>`;
  return layout(ctx, { title: `${kindLabel[kind]} à venda · ${ctx.loja.nome}`, description: `${kindLabel[kind]} à venda na ${ctx.loja.nome}${ctx.loja.cidade ? `, ${ctx.loja.cidade}` : ""}.`, path: `/${kindPath[kind]}`, current: kind, body, preview });
}

export function vehiclePage(ctx: SiteCtx, v: SiteVehicle, related: SiteVehicle[], enviado: boolean, preview = false) {
  const { base, site, loja } = ctx;
  const titulo = `${v.marca} ${v.modelo} ${v.versao ?? ""} ${ano(v)}`.replace(/\s+/g, " ").trim();
  const url = `${ctx.origin}${base}/veiculo/${v.slug}`;
  const wa = waLink(site.whatsapp || loja.telefone, `Olá! Tenho interesse no ${titulo} (ref. ${v.id}) que vi no site: ${url}`);
  const fotos = v.fotos ?? [];
  const specs: [string, string | null | undefined][] = [
    ["Ano", ano(v)],
    ["Quilometragem", kmLabel(v)],
    ["Câmbio", v.cambio],
    ["Combustível", v.combustivel],
    ["Cor", v.cor],
    ["Carroceria", v.carroceria],
    ["Portas", v.portas ? String(v.portas) : null],
    ["Final da placa", v.final_placa],
    ...Object.entries(v.ficha ?? {}).slice(0, 6),
  ];
  const body = `<div class="w" style="padding-top:32px">
<nav class="crumb" aria-label="Caminho"><a href="${base}/">Início</a> / <a href="${base}/${kindPath[v.kind]}">${kindLabel[v.kind]}</a> / <span>${esc(v.modelo)}</span></nav>
<div class="det"><div class="gal" data-n="${fotos.length}">
${fotos.length ? `<div class="main"><img id="gimg" src="${esc(fotos[0].url)}" alt="${esc(titulo)}, foto 1 de ${fotos.length}" fetchpriority="high">${fotos.length > 1 ? `<button class="nav prev" aria-label="Foto anterior" onclick="g(-1)">‹</button><button class="nav next" aria-label="Próxima foto" onclick="g(1)">›</button><span class="cnt" id="gcnt">1 / ${fotos.length}</span>` : ""}</div>
${fotos.length > 1 ? `<div class="thumbs">${fotos.map((f, i) => `<button aria-label="Ver foto ${i + 1}" aria-current="${i === 0}" onclick="g(${i},1)"><img src="${esc(f.url)}" alt="" loading="lazy"></button>`).join("")}</div>` : ""}` : `<div class="main"><div class="noph">${esc(loja.nome)}</div></div>`}
</div><div><p style="color:var(--z4)">${esc(v.marca)}</p><h1 class="d" style="font-size:60px;line-height:.88">${esc(v.modelo)}</h1>${v.versao ? `<p style="margin-top:8px;font-size:18px;color:var(--z3)">${esc(v.versao)}</p>` : ""}
<div style="margin-top:24px;display:flex;flex-wrap:wrap;align-items:center;gap:12px"><span class="plate" style="padding:6px 16px"><span class="d" style="font-size:36px;color:#0a0a0a">${site.mostrar_precos ? brl(precoDe(v)) : "Consulte"}</span></span>${v.status === "reservado" ? '<span style="background:#fff;color:#000;border-radius:4px;padding:4px 10px;font-size:14px;font-weight:600">Reservado</span>' : ""}</div>
${v.preco_promocional && v.preco && v.preco > v.preco_promocional && site.mostrar_precos ? `<p style="margin-top:8px;color:var(--z5);text-decoration:line-through">${brl(v.preco)}</p>` : ""}
<p style="margin-top:12px;font-size:14px;color:var(--z4)">${esc(site.condicoes[0]?.texto ?? "Financiamos com e sem entrada, sujeito à análise de crédito.")}</p>
${wa ? `<a class="btn btn-wa" style="margin-top:24px" href="${esc(wa)}" target="_blank" rel="noopener">${WA_SVG}Tenho interesse neste veículo</a>` : ""}
<dl class="sp">${specs.filter(([, x]) => x).map(([k, x]) => `<div><dt>${esc(k)}</dt><dd>${esc(x)}</dd></div>`).join("")}</dl>
${enviado ? `<div class="ok" style="margin-top:24px">Recebemos seu contato. O vendedor da vez vai chamar você no WhatsApp.</div>` : leadForm(ctx, v, preview)}
</div></div>
<div class="det" style="margin-top:56px"><div>${v.descricao ? `<h2 class="d" style="font-size:30px;font-weight:800">Sobre ${v.kind === "moto" ? "esta moto" : v.kind === "bike" ? "esta bike" : "este carro"}</h2><p style="margin-top:12px;max-width:70ch;white-space:pre-line;line-height:1.7;color:var(--z3)">${esc(v.descricao)}</p>` : ""}
${v.destaques?.length ? `<ul class="ops">${v.destaques.map((d) => `<li>${CHECK}${esc(d)}</li>`).join("")}</ul>` : ""}</div>
${v.opcionais?.length ? `<div><h2 class="d" style="font-size:30px;font-weight:800">${v.kind === "carro" ? "Opcionais" : "Itens e acessórios"}</h2><ul class="ops">${v.opcionais.map((o) => `<li>${CHECK}${esc(o)}</li>`).join("")}</ul></div>` : ""}</div>
${related.length ? `<section style="margin-top:80px" aria-labelledby="rel"><h2 id="rel" class="d" style="font-size:40px">Você também pode gostar</h2><div class="grid">${related.map((r) => card(ctx, r)).join("")}</div></section>` : ""}
</div>
<script>var F=${JSON.stringify(fotos.map((f) => f.url)).replace(/</g, "\\u003c")},I=0;function g(d,abs){if(!F.length)return;I=abs?d:(I+d+F.length)%F.length;var im=document.getElementById('gimg');im.src=F[I];im.alt=${JSON.stringify(titulo)}+', foto '+(I+1)+' de '+F.length;var c=document.getElementById('gcnt');if(c)c.textContent=(I+1)+' / '+F.length;document.querySelectorAll('.thumbs button').forEach(function(b,k){b.setAttribute('aria-current',k===I)})}document.addEventListener('keydown',function(e){if(e.key==='ArrowRight')g(1);if(e.key==='ArrowLeft')g(-1)})</script>`;
  return layout(ctx, {
    title: `${titulo} · ${loja.nome}`,
    description: `${titulo}${v.km != null ? `, ${kmLabel(v)}` : ""}${site.mostrar_precos && precoDe(v) ? `, ${brl(precoDe(v))}` : ""}. ${loja.nome}${loja.cidade ? `, ${loja.cidade}` : ""}.`,
    path: `/veiculo/${v.slug}`,
    current: v.kind,
    image: fotos[0]?.url,
    body,
    preview,
    jsonLd: {
      "@context": "https://schema.org",
      "@type": v.kind === "moto" ? "Motorcycle" : "Car",
      name: titulo,
      brand: v.marca,
      model: v.modelo,
      vehicleModelDate: String(v.ano_modelo ?? ""),
      color: v.cor ?? undefined,
      image: fotos.slice(0, 5).map((f) => (f.url.startsWith("http") ? f.url : `${ctx.origin}${f.url}`)),
      offers: site.mostrar_precos && precoDe(v) ? { "@type": "Offer", price: precoDe(v), priceCurrency: "BRL", availability: "https://schema.org/InStock", url } : undefined,
    },
  });
}

export function okPage(ctx: SiteCtx) {
  const body = `<div class="w" style="padding-top:96px;max-width:40rem"><h1 class="d" style="font-size:64px;line-height:.9">Recebemos seu contato.</h1>
<p style="margin-top:16px;font-size:18px;color:var(--z3)">O vendedor da vez vai chamar você no WhatsApp em instantes. Enquanto isso, veja o estoque.</p>
<div style="margin-top:28px;display:flex;gap:12px;flex-wrap:wrap">${ctx.kinds.map((k) => `<a class="btn btn-w" href="${ctx.base}/${kindPath[k]}">Ver ${kindLabel[k].toLowerCase()}</a>`).join("")}</div></div>`;
  return layout(ctx, { title: `Contato recebido · ${ctx.loja.nome}`, description: "Contato recebido.", path: "/contato", body });
}

export function notFoundPage(ctx: SiteCtx) {
  const body = `<div class="w" style="padding-top:96px"><h1 class="d" style="font-size:72px;line-height:.9">Página não encontrada</h1><p style="margin-top:16px;color:var(--z4)">Esse veículo pode já ter sido vendido.</p><a class="btn btn-w" style="margin-top:24px" href="${ctx.base}/">Voltar ao início</a></div>`;
  return layout(ctx, { title: `Página não encontrada · ${ctx.loja.nome}`, description: "Página não encontrada.", path: "/404", body });
}

export { kindSing };
