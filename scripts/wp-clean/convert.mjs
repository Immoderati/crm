// Pulizia del testo importato da WordPress: HTML, blocchi dell'editor e codici
// tra parentesi quadre -> testo semplice nel formato del CRM (vedi
// src/components/simple-markdown.tsx): paragrafi separati da una riga vuota,
// titoli con #, grassetto con **, elenchi con - o 1., citazioni con >, righe
// "---" e immagini a riga propria: ![didascalia](indirizzo).
//
// Funzioni pure, nessuna rete: si provano con tests/unit/wp-clean.test.ts.
// Guida: docs/brain/importazione.md ("Pulizia del testo").

const BREAK = "\u0001"; // fine di un blocco (riga vuota)
const SOFT = "\u0002"; // a capo semplice

const NAMED = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", sbquo: "‚", bdquo: "„",
  hellip: "…", ndash: "–", mdash: "—", laquo: "«", raquo: "»", middot: "·", bull: "•",
  euro: "€", pound: "£", copy: "©", reg: "®", deg: "°", sect: "§", times: "×",
  agrave: "à", egrave: "è", eacute: "é", igrave: "ì", ograve: "ò", ugrave: "ù",
  Agrave: "À", Egrave: "È", Eacute: "É", Igrave: "Ì", Ograve: "Ò", Ugrave: "Ù",
  acirc: "â", ecirc: "ê", ccedil: "ç", ntilde: "ñ", uuml: "ü", ouml: "ö", auml: "ä",
};

export function decodeEntities(text) {
  return text.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([a-zA-Z][a-zA-Z0-9]*));/g, (m, dec, hex, name) => {
    if (name) return Object.hasOwn(NAMED, name) ? NAMED[name] : m;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    if (!Number.isInteger(code) || code < 32 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return " ";
    return String.fromCodePoint(code);
  });
}

// Elementi il cui contenuto non si porta dietro.
const DROP = new Set(["script", "style", "noscript", "form", "header", "footer", "nav", "template", "button", "select", "textarea", "svg", "head"]);
const BLOCK = new Set(["p", "div", "section", "article", "aside", "main", "figure", "table", "tbody", "thead", "tfoot", "ul", "ol", "dl", "dt", "dd", "details", "summary", "center", "address"]);
const VOID = new Set(["br", "hr", "img", "input", "meta", "link", "source", "col", "wbr"]);
const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+|</g;

function attrs(raw) {
  const out = {};
  for (const m of raw.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    out[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? "");
  }
  return out;
}

function absoluteUrl(u) {
  let s = String(u ?? "").trim();
  if (s.startsWith("//")) s = `https:${s}`;
  if (!/^(https?:\/\/|mailto:)/i.test(s)) return "";
  if (/^https?:/i.test(s)) {
    try {
      s = new URL(s).href;
    } catch {
      return "";
    }
  }
  return s.replace(/\(/g, "%28").replace(/\)/g, "%29").replace(/\s/g, "%20");
}

/** Le immagini servite dalla CDN di Jetpack (i0.wp.com/immoderati.it/...) tornano all'indirizzo originale. */
function cdnToOrigin(url) {
  const m = url.match(/^https:\/\/i[0-3]\.wp\.com\/((?:www\.)?immoderati\.it\/wp-content\/uploads\/[^?#]*)/i);
  return m ? `https://${m[1]}` : url;
}

/** Gli embed (YouTube, Vimeo...) diventano l'indirizzo della pagina del video. */
function embedToUrl(src) {
  const url = absoluteUrl(src);
  if (!url) return "";
  const yt = url.match(/^https?:\/\/(?:www\.)?youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})/i);
  if (yt) return `https://www.youtube.com/watch?v=${yt[1]}`;
  return url;
}

function oneLine(s) {
  return s.replace(/[\r\n\t ]+/g, " ").replace(/[[\]]/g, "").trim();
}

/** Codici tra parentesi quadre di WordPress e dei suoi plugin. */
export function replaceShortcodes(src) {
  return (
    src
      // [caption ...]<img ...> testo[/caption] -> figura con didascalia
      .replace(/\[caption\b[^\]]*\]([\s\S]*?)\[\/caption\]/gi, (_, inner) => {
        const m = inner.match(/^\s*((?:<a\b[^>]*>\s*)?<img\b[^>]*>(?:\s*<\/a>)?)\s*([\s\S]*)$/i);
        return m ? `<figure>${m[1]}<figcaption>${m[2]}</figcaption></figure>` : `<p>${inner}</p>`;
      })
      // [embed]indirizzo[/embed], [embedyt]indirizzo[/embedyt]
      .replace(/\[(embed|embedyt|video|audio)\b[^\]]*\]\s*([\s\S]*?)\s*\[\/\1\]/gi, (_, _t, url) => `<p>${url.trim()}</p>`)
      // codici di plugin che non hanno un testo da tenere
      .replace(/\[\/?(?:emailpetition|penci_related_posts|gallery|playlist|vc_[a-z_]+|contact-form-7|jetpack[a-z_-]*)\b[^\]]*\]/gi, "")
  );
}

/**
 * HTML di WordPress -> testo del CRM.
 * `autop`: se il testo non usa i blocchi dell'editor, WordPress mostrava ogni
 * "a capo" come interruzione di riga e due "a capo" come nuovo paragrafo
 * (funzione wpautop); si fa lo stesso. Con i blocchi, gli a capo valgono come spazi.
 */
export function wpToText(source) {
  const html = replaceShortcodes(String(source ?? "").replace(/\r\n?/g, "\n"));
  const autop = !/<!--\s*wp:/.test(html);
  let out = "";
  let bold = 0;
  let pre = 0;
  let inLi = 0;
  const lists = []; // { ordered, n }
  const links = []; // { href, start }
  const quotes = []; // start
  const figures = []; // { start, caption, hasImage }
  const captionStack = []; // { start, figure }
  const dropStack = []; // nome dell'elemento che stiamo saltando, con la sua profondità
  let dropDepth = 0;
  let cell = false;

  const push = (s) => {
    out += s;
  };

  for (const m of html.matchAll(TOKEN)) {
    const tok = m[0];
    if (tok.startsWith("<!--") || tok.startsWith("<![CDATA[")) continue;

    const isTag = m[2] !== undefined;
    if (!isTag) {
      if (dropStack.length) continue;
      if (tok === "<") {
        push("<");
        continue;
      }
      let t = decodeEntities(tok);
      if (pre) {
        push(t);
        continue;
      }
      // Due a capo di fila = nuovo paragrafo, in ogni caso.
      t = t.replace(/[ \t]*\n(?:[ \t]*\n)+[ \t]*/g, BREAK);
      t = autop ? t.replace(/[ \t]*\n[ \t]*/g, SOFT) : t.replace(/\s*\n\s*/g, " ");
      push(t.replace(/[ \t ]+/g, " "));
      continue;
    }

    const closing = m[1] === "/";
    const name = m[2].toLowerCase();
    const a = closing ? {} : attrs(m[3]);
    const selfClosed = /\/\s*$/.test(m[3]) || VOID.has(name);

    // Contenuto nascosto o da scartare: si salta fino alla chiusura dello stesso elemento.
    if (dropStack.length) {
      if (name === dropStack[0]) {
        if (closing) {
          dropDepth -= 1;
          if (dropDepth === 0) dropStack.pop();
        } else if (!selfClosed) dropDepth += 1;
      }
      continue;
    }
    if (!closing && !selfClosed) {
      const hidden = a.hidden !== undefined || /display\s*:\s*none/i.test(a.style ?? "") || a.id === "hiddenContent" || /\bscreen-reader-text\b/.test(a.class ?? "");
      if (DROP.has(name) || hidden) {
        dropStack.push(name);
        dropDepth = 1;
        continue;
      }
    }

    switch (name) {
      case "br":
        push(pre ? "\n" : SOFT);
        break;
      case "hr":
        push(`${BREAK}---${BREAK}`);
        break;
      case "img": {
        const src = cdnToOrigin(absoluteUrl(a.src || a["data-src"] || a["data-lazy-src"]));
        const alt = oneLine(a.alt ?? "");
        if (/\b(emoji|wp-smiley)\b/.test(a.class ?? "") || /\/\/s\.w\.org\//.test(src)) {
          push(alt);
          break;
        }
        if (!src) break;
        push(`${BREAK}![${alt}](${src})${BREAK}`);
        if (figures.length) figures[figures.length - 1].hasImage = true;
        break;
      }
      case "iframe":
      case "video":
      case "audio":
      case "source": {
        const url = embedToUrl(a.src);
        if (url) push(`${BREAK}${url}${BREAK}`);
        if (name === "iframe" && !closing && !selfClosed) {
          dropStack.push("iframe");
          dropDepth = 1;
        }
        break;
      }
      case "strong":
      case "b":
        if (!closing) {
          if (bold++ === 0) push("**");
        } else if (bold > 0 && --bold === 0) push("**");
        break;
      case "a":
        if (!closing) links.push({ href: absoluteUrl(a.href), start: out.length });
        else {
          const l = links.pop();
          if (!l) break;
          const label = out.slice(l.start);
          const plain = label.replace(/[\u0001\u0002*]/g, "").trim();
          const onlyImages = !plain.replace(/!\[[^\]]*\]\([^)]*\)/g, "").trim();
          if (l.href && plain && !onlyImages && plain !== l.href && plain.replace(/\/$/, "") !== l.href.replace(/\/$/, "")) {
            push(` (${l.href})`);
          } else if (l.href && !plain) {
            out = `${out.slice(0, l.start)}${l.href}`;
          }
        }
        break;
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        if (!closing) push(`${BREAK}${"#".repeat(Math.min(Number(name[1]), 4))} `);
        else push(BREAK);
        break;
      case "ul":
      case "ol":
        if (!closing) {
          if (!lists.length) push(BREAK);
          lists.push({ ordered: name === "ol", n: 0 });
        } else {
          lists.pop();
          if (!lists.length) push(BREAK);
        }
        break;
      case "li":
        if (!closing) {
          const l = lists[lists.length - 1];
          const indent = "  ".repeat(Math.max(0, lists.length - 1));
          if (l) l.n += 1;
          push(`${SOFT}${indent}${l?.ordered ? `${l.n}. ` : "- "}`);
          inLi += 1;
        } else if (inLi > 0) inLi -= 1;
        break;
      case "blockquote":
        if (!closing) {
          push(BREAK);
          quotes.push(out.length);
        } else {
          const start = quotes.pop();
          if (start !== undefined) {
            const body = tidy(out.slice(start));
            out = out.slice(0, start);
            if (body) push(body.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n"));
          }
          push(BREAK);
        }
        break;
      case "figure":
        if (!closing) {
          push(BREAK);
          figures.push({ start: out.length, caption: "", hasImage: false });
        } else {
          const f = figures.pop();
          if (f && f.hasImage && f.caption) {
            // La didascalia diventa il testo alternativo dell'ultima immagine.
            const i = out.lastIndexOf("![", out.length);
            const close = i >= 0 ? out.indexOf("](", i) : -1;
            if (i >= f.start && close > i) out = `${out.slice(0, i)}![${oneLine(f.caption)}${out.slice(close)}`;
          }
          push(BREAK);
        }
        break;
      case "figcaption":
        if (!closing) {
          const f = figures[figures.length - 1];
          captionStack.push({ start: out.length, figure: f });
          if (!f) push(BREAK);
        } else {
          const c = captionStack.pop();
          if (c?.figure) {
            c.figure.caption = tidy(out.slice(c.start)).replace(/\n+/g, " ");
            out = out.slice(0, c.start);
          } else push(BREAK);
        }
        break;
      case "pre":
        if (!closing) {
          push(BREAK);
          pre += 1;
        } else {
          pre = Math.max(0, pre - 1);
          push(BREAK);
        }
        break;
      case "tr":
        push(BREAK);
        cell = false;
        break;
      case "td":
      case "th":
        if (!closing) {
          if (cell) push(" | ");
          cell = true;
        }
        break;
      default:
        if (BLOCK.has(name) || name === "p") {
          if (!(inLi > 0 && (name === "p" || name === "div"))) push(BREAK);
          else if (closing) push(" ");
        }
    }
  }

  return tidy(out);
}

/** Sistema gli spazi e le righe vuote del testo prodotto. */
function tidy(text) {
  return text
    .replaceAll(BREAK, "\n\n")
    .replaceAll(SOFT, "\n")
    .replace(/ /g, " ")
    // il grassetto non deve avere spazi dentro i segni: "** a **" -> " **a** "
    .replace(/\*\*([^*\n]*?)\*\*/g, (_, inner) => {
      const lead = inner.match(/^\s*/)[0];
      const trail = inner.match(/\s*$/)[0];
      const core = inner.trim();
      return core ? `${lead}**${core}**${trail}` : `${lead}${trail}`;
    })
    .replace(/\*\*(\s*)\*\*/g, "$1")
    .replace(/[ \t]+\n/g, "\n")
    // spazi a inizio riga: restano solo i rientri degli elenchi annidati
    .replace(/\n([ \t]+)((?:[-*•]|\d+\.)[ \t])?/g, (_, sp, marker) => (marker ? `\n${sp}${marker}` : "\n"))
    .replace(/(\S)[ \t]{2,}/g, "$1 ")
    // un elemento di elenco che contiene solo un'immagine non è un elenco
    .replace(/^[ \t]*(?:[-*•]|\d+\.)\s+(!\[)/gm, "$1")
    // titoli vuoti e elenchi vuoti
    .replace(/^#{1,4}[ \t]*$/gm, "")
    .replace(/^[ \t]*(?:[-*•]|\d+\.)[ \t]*$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .split("\n\n")
    .map(fixBold)
    .join("\n\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Nei titoli il grassetto è inutile; e un "**" senza la sua coppia, nello stesso
// paragrafo, si vedrebbe così com'è: meglio toglierli tutti.
function fixBold(par) {
  const stripped = par.replace(/^(#{1,4} .*)$/gm, (l) => l.replaceAll("**", ""));
  return (stripped.match(/\*\*/g)?.length ?? 0) % 2 ? stripped.replaceAll("**", "") : stripped;
}

/** Gli indirizzi delle immagini di un testo già pulito: righe `![alt](indirizzo)`. */
export function imageUrls(text) {
  const out = [];
  for (const m of String(text).matchAll(/^!\[[^\]\n]*\]\((\S+?)\)[ \t]*$/gm)) out.push(m[1]);
  return out;
}

/** Cambia gli indirizzi delle immagini secondo la mappa (vecchio -> nuovo). */
export function rewriteImageUrls(text, map) {
  return String(text).replace(/^(!\[[^\]\n]*\]\()(\S+?)(\)[ \t]*)$/gm, (all, a, url, b) => (map.has(url) ? `${a}${map.get(url)}${b}` : all));
}

/** Dice se un testo ha ancora bisogno della pulizia (HTML, blocchi o codici di WordPress). */
export function needsCleaning(text) {
  return /<!--|<\/?[a-zA-Z][a-zA-Z0-9]*(\s[^>]*)?\/?>|\[\/?(caption|embed|embedyt|gallery|emailpetition|penci_related_posts)\b|&(?:[a-z]+|#\d+|#x[0-9a-f]+);/i.test(String(text));
}
