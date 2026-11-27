import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/** Pedaços de tela usados nas páginas de gestão da loja. */

export function Kpi({ icon: Icon, label, value, hint, tone = "azul", className }: { icon: LucideIcon; label: string; value: ReactNode; hint?: ReactNode; tone?: "azul" | "amarelo" | "verde" | "vermelho"; className?: string }) {
  return (
    <div className={cn("glow-card rounded-2xl p-4", className)}>
      <div className="flex items-center gap-3">
        <span className={cn("icon-tile size-9 shrink-0", tone !== "azul" && tone)}>
          <Icon className="size-[17px]" />
        </span>
        <span className="text-sm text-muted-foreground">{label}</span>
      </div>
      <p className="num mt-3 truncate text-[28px] font-semibold leading-none text-white">{value}</p>
      {hint && <p className="mt-1.5 text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Panel({ title, icon: Icon, tone, actions, children, className, bodyClass }: { title: ReactNode; icon?: LucideIcon; tone?: "amarelo" | "verde" | "vermelho"; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={cn("glow-card rounded-2xl", className)}>
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pb-3 pt-5">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && (
            <span className={cn("icon-tile size-9 shrink-0", tone)}>
              <Icon className="size-[17px]" />
            </span>
          )}
          <h2 className="truncate text-xl font-semibold text-white">{title}</h2>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </header>
      <div className={cn("px-5 pb-5", bodyClass)}>{children}</div>
    </section>
  );
}

export function Field({ label, htmlFor, hint, children, className }: { label: string; htmlFor?: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="grid place-items-center rounded-xl border border-dashed border-border px-6 py-10 text-center">
      <Icon className="size-7 text-muted-foreground" />
      <p className="mt-3 font-medium text-white">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

export function Pill({ children, tone = "neutro" }: { children: ReactNode; tone?: "neutro" | "verde" | "amarelo" | "vermelho" | "azul" }) {
  const c = {
    neutro: "bg-white/[0.06] text-muted-foreground",
    verde: "bg-verde/15 text-[#9fe3bf]",
    amarelo: "bg-faixa/15 text-[#ffd860]",
    vermelho: "bg-sinal/15 text-[#ffab9c]",
    azul: "bg-brilho/15 text-[#a9c4ff]",
  }[tone];
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium", c)}>{children}</span>;
}

/** "R$ 1.234,56", "1234,56", "1.234" → número. */
export function parseMoney(s: string): number | null {
  const t = s.replace(/[^\d,.-]/g, "");
  if (!t) return null;
  const n = t.includes(",") ? Number(t.replace(/\./g, "").replace(",", ".")) : Number(t.replace(/\.(?=\d{3}(\D|$))/g, ""));
  return Number.isFinite(n) ? n : null;
}
export const moneyIn = (n: number | null | undefined) => (n == null ? "" : n.toLocaleString("pt-BR", { maximumFractionDigits: 2 }));
export const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
export const dateBR = (iso: string | null | undefined) => (iso ? new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("pt-BR") : "—");
export const mesLabel = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }).replace(". de ", "/").replace(".", "");

export const UFS = ["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"];

/** Busca o endereço pelo CEP (ViaCEP). */
export async function buscaCep(cep: string) {
  const d = cep.replace(/\D/g, "");
  if (d.length !== 8) return null;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${d}/json/`);
    const j = await r.json();
    if (j.erro) return null;
    return { logradouro: j.logradouro as string, bairro: j.bairro as string, municipio: j.localidade as string, uf: j.uf as string };
  } catch {
    return null;
  }
}

/** Abre um documento do servidor (contrato, DANFE) numa aba, com a loja escolhida. */
export function openDoc(url: string) {
  const loja = localStorage.getItem("arranque-loja");
  window.open(loja ? `${url}${url.includes("?") ? "&" : "?"}loja=${loja}` : url, "_blank", "noopener");
}
