# site2tokens

Extrai **tokens de design** — cores, fontes, spacing, border-radius e shadows — de
qualquer site público e gera `tokens.json` + `tokens.css` prontos para usar no seu
projeto. Depende só do [Playwright](https://playwright.dev) (Microsoft), sem pacotes
de terceiros de baixa reputação.

> Serve para **inicializar** um design system a partir de uma referência — não para
> reproduzir o site pixel a pixel.

## Instalação

```bash
npm install
npx playwright install chromium   # baixa o browser (uma vez)
```

## Uso

```bash
# extrai de um site e grava em ./design-system/
node site2tokens.mjs https://stripe.com

# variante dark / viewport mobile / pasta de saída custom
node site2tokens.mjs https://stripe.com --dark --mobile --out tokens/

# valida a lógica interna (não abre browser)
node site2tokens.mjs --self-check
```

Se instalar globalmente (`npm i -g .`), o comando fica disponível como `site2tokens`.

### Opções

| Flag | Efeito |
|------|--------|
| `--dark` | Extrai a variante dark mode (quando o site suporta) |
| `--mobile` | Usa viewport mobile (390×844) na extração |
| `--out <dir>` | Diretório de saída (padrão: `design-system`) |
| `--self-check` | Roda os asserts internos e sai (sem browser) |

## Saída

**`tokens.json`**

```json
{
  "source": { "url": "https://stripe.com", "extractor": "site2tokens" },
  "colors": {
    "foreground": "rgb(0, 0, 0)",
    "background": "rgb(255, 255, 255)",
    "primary": "rgb(83, 58, 253)",
    "secondary": "rgb(80, 97, 122)",
    "accent": "rgb(6, 27, 49)",
    "palette": ["rgb(0, 0, 0)", "rgb(83, 58, 253)", "..."]
  },
  "typography": { "bodyFont": "sohne-var, ...", "headingFont": "..." },
  "spacing": { "scale": ["2px", "4px", "8px", "..."] },
  "radius":  { "scale": ["3px", "4px", "..."] },
  "shadows": { "scale": ["rgba(50,50,93,.12) 0px 16px 32px 0px", "..."] }
}
```

**`tokens.css`**

```css
:root {
  --color-foreground: rgb(0, 0, 0);
  --color-background: rgb(255, 255, 255);
  --color-primary: rgb(83, 58, 253);
  --color-secondary: rgb(80, 97, 122);
  --color-accent: rgb(6, 27, 49);
  --font-body: sohne-var, "SF Pro Display", sans-serif;
  --space-1: 2px;
  --radius-1: 3px;
  --shadow-1: rgba(50, 50, 93, 0.12) 0px 16px 32px 0px;
  /* ... */
}
```

## Como funciona

1. Abre a página num Chromium headless (Playwright).
2. Injeta um coletor que percorre os elementos **visíveis** e conta a frequência de
   cada valor de estilo computado (`getComputedStyle`).
3. Escolhe os tokens por frequência e classifica cores por saturação:
   - **neutros** (preto/branco/cinza) → `foreground` / `background`
   - **cores vívidas** (saturação > 0.25) → `primary` / `secondary` / `accent`
4. Gera `tokens.json` e `tokens.css`.

## Limitações

- Cores semânticas são heurística por saturação — não lê nomes de variáveis CSS
  (`--brand-*`) que o site declare.
- Uma única página não representa todo o design system de um produto.
- Trate o site-alvo e a saída como conteúdo de terceiros: revise antes de aplicar.

## Licença

MIT — veja [LICENSE](LICENSE).
