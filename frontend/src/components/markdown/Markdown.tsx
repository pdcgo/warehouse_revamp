import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import ReactMarkdown, { defaultUrlTransform } from "react-markdown";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Blockquote, Box, Code, Heading, Icon, Link, List, Separator, Table, Text } from "@chakra-ui/react";
import { Image as ImageIcon, Square, SquareCheck } from "lucide-react";

export const description =
  "Formatted text a person typed (Markdown) drawn in the app's own type and colours: headings, bold / italic, bulleted and numbered lists, links, inline and block code, quotes, tables and task lists (GitHub's marks). SAFE by construction: raw HTML is never drawn (it is dropped, not escaped into view), a picture is never loaded — an image mark shows as a link to its address with its alt text — every link opens in a new tab with `rel=\"noopener noreferrer\"`, and a link whose address is not http(s), mailto or a relative path (a `javascript:` one) is drawn as plain text.";

// FORMATTED TEXT, DRAWN SAFELY — first for an app's **Cara pakai** guide (apps-get-a-detail-page-an-icon-and-a-markdown-
// guide: *"formatted text (Markdown: headings, bold / italic, bulleted and numbered lists, links, code, quotes, tables)"*),
// shared because any later free-text field that wants marks wants the same rules.
//
//   # Pasang ekstensi          → a title the size of a card's (18), never the page's
//   1. Unduh zip-nya           → the app's numbered list
//   [panduan](https://…)       → a rose link, a new tab, noopener
//   ![layar](https://…/a.png)  → 🖼 layar  — a LINK to the picture, never the picture (pictures were option C)
//   <script>…</script>         → nothing at all
//
// ⚠ THE SAFETY IS FOUR SETTINGS — each pinned by a story (Components/Markdown/Markdown) and a mutation:
//   - `skipHtml`: raw HTML in the text is dropped. react-markdown never draws it as HTML anyway (no rehype-raw), but
//     without `skipHtml` it would show the tags as literal text.
//   - `img` → a link: an image mark would otherwise load a picture from any address the writer typed (a tracking
//     pixel, a huge file) — the owner chose text without pictures.
//   - `a` → `target="_blank" rel="noopener noreferrer"`: the guide's links leave the app in a new tab, and the page
//     they open gets no handle back to ours (`window.opener`).
//   - `urlTransform` is react-markdown's own `defaultUrlTransform`: an address that is not http(s), mailto, tel, irc(s),
//     xmpp or relative comes back empty, and an empty address is drawn as the link's plain text (`data-md-inert`).
//
// Headings step down two levels in the document (a guide's `#` is an h3): the page above it owns h1 and its section
// cards h2, so a guide never outranks the page it sits on.

/** The tags a guide's headings are drawn as — two below the page's own. */
const HEADING_TAG = { h1: "h3", h2: "h4", h3: "h5", h4: "h6", h5: "h6", h6: "h6" } as const;
/** Their sizes, on the app's type scale: a card title (18), a section (15), then the body size, bold. */
const HEADING_SIZE = { h1: "lg", h2: "0.9375rem", h3: "sm", h4: "sm", h5: "sm", h6: "sm" } as const;

/** The address a link or picture may keep — react-markdown's own check, kept as is. */
export const markdownUrl = (url: string) => defaultUrlTransform(url);

function heading(level: keyof typeof HEADING_TAG) {
  return function MarkdownHeading({ children }: { children?: ReactNode }) {
    return (
      <Heading as={HEADING_TAG[level]} fontSize={HEADING_SIZE[level]} fontWeight="bold" mt="3" mb="1.5" _first={{ mt: "0" }} data-md={level}>
        {children}
      </Heading>
    );
  };
}

/** A link out of the app: a new tab, no handle back to the page — or, with no address left, its plain text. */
function OutLink({ href, children, image }: { href?: string; children?: ReactNode; image?: boolean }) {
  if (!href) {
    return (
      <Text as="span" data-md-inert="">
        {children}
      </Text>
    );
  }

  return (
    <Link
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      colorPalette="brand"
      textDecoration="underline"
      textUnderlineOffset="2px"
      wordBreak="break-word"
      data-md-link=""
      data-md-image={image ? "" : undefined}
    >
      {image && <Icon as={ImageIcon} boxSize="3.5" flexShrink={0} />}
      {children}
    </Link>
  );
}

/** A task list's box: ticked or open, said to a screen reader; never a control. */
function TaskBox({ done }: { done: boolean }) {
  const { t } = useTranslation();

  // The icon itself is aria-hidden (lucide's default), so the words sit on the box around it. Inline, before the task's
  // words — a flex row would spread the words' bold and code apart.
  return (
    <Box
      as="span"
      display="inline-flex"
      verticalAlign="-0.2em"
      me="1.5"
      role="img"
      aria-label={done ? t("markdown.taskDone") : t("markdown.taskOpen")}
      data-md-task={done ? "done" : "open"}
    >
      <Icon as={done ? SquareCheck : Square} boxSize="4" color={done ? "success.fg" : "fg.muted"} />
    </Box>
  );
}

const COMPONENTS: Components = {
  h1: heading("h1"),
  h2: heading("h2"),
  h3: heading("h3"),
  h4: heading("h4"),
  h5: heading("h5"),
  h6: heading("h6"),
  p: ({ children }) => (
    <Text mb="2" _last={{ mb: "0" }}>
      {children}
    </Text>
  ),
  a: ({ href, children }) => <OutLink href={href}>{children}</OutLink>,
  // NO PICTURES: an image mark is a link to its address, named by its alt text (the address when it has none).
  img: ({ src, alt }) => {
    const href = typeof src === "string" ? src : undefined;
    return (
      <OutLink href={href} image>
        {alt || href || ""}
      </OutLink>
    );
  },
  ul: ({ children, className }) => (
    <List.Root as="ul" ps={className?.includes("contains-task-list") ? "1" : "5"} mb="2" gap="1" data-md="ul">
      {children}
    </List.Root>
  ),
  ol: ({ children, start }) => (
    <List.Root as="ol" ps="5" mb="2" gap="1" listStyleType="decimal" data-md="ol" {...(start ? { start } : {})}>
      {children}
    </List.Root>
  ),
  li: ({ children, className }) => {
    const task = className?.includes("task-list-item");
    return (
      <List.Item listStyleType={task ? "none" : undefined} data-md={task ? "task" : "li"}>
        {children}
      </List.Item>
    );
  },
  // A task's box — GFM draws a disabled <input>; here it is the box icon, ticked or not, which nobody can click.
  input: ({ checked }) => <TaskBox done={checked === true} />,
  blockquote: ({ children }) => (
    <Blockquote.Root mb="2" data-md="quote">
      <Blockquote.Content>{children}</Blockquote.Content>
    </Blockquote.Root>
  ),
  // Inline code is `code` alone; a fenced block is `pre > code`, drawn by `pre` (its code then plain inside).
  code: ({ children, className }) =>
    className?.startsWith("language-") ? (
      <code className={className}>{children}</code>
    ) : (
      <Code size="sm" data-md="code">
        {children}
      </Code>
    ),
  pre: ({ children }) => (
    <Box
      as="pre"
      bg="bg.muted"
      borderWidth="1px"
      borderColor="border"
      rounded="l2"
      px="3"
      py="2"
      mb="2"
      fontFamily="mono"
      fontSize="xs"
      overflowX="auto"
      whiteSpace="pre"
      css={{ "& code": { background: "transparent", padding: 0, fontSize: "inherit" } }}
      data-md="pre"
    >
      {children}
    </Box>
  ),
  hr: () => <Separator my="3" data-md="hr" />,
  // A table scrolls inside its own box, never past a phone's edge (nothing-runs-past-a-phones-edge).
  table: ({ children }) => (
    <Box overflowX="auto" maxW="full" mb="2" data-md="table">
      <Table.Root size="sm" variant="outline" w="auto">
        {children}
      </Table.Root>
    </Box>
  ),
  thead: ({ children }) => <Table.Header>{children}</Table.Header>,
  tbody: ({ children }) => <Table.Body>{children}</Table.Body>,
  tr: ({ children }) => <Table.Row>{children}</Table.Row>,
  th: ({ children, style }) => <Table.ColumnHeader textAlign={style?.textAlign}>{children}</Table.ColumnHeader>,
  td: ({ children, style }) => <Table.Cell textAlign={style?.textAlign}>{children}</Table.Cell>,
};

const REMARK_PLUGINS = [remarkGfm];

export function Markdown({ children, testId }: { children: string; testId?: string }) {
  return (
    <Box fontSize="sm" lineHeight="1.6" overflowWrap="anywhere" minW="0" data-testid={testId}>
      <ReactMarkdown remarkPlugins={REMARK_PLUGINS} skipHtml urlTransform={markdownUrl} components={COMPONENTS}>
        {children}
      </ReactMarkdown>
    </Box>
  );
}
