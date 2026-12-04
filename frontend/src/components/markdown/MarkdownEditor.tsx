import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Flex, Icon, Tabs, Text, Textarea } from "@chakra-ui/react";
import { Eye, PenLine } from "lucide-react";

import { CharCount } from "../inputs/CharCount";
import { Markdown } from "./Markdown";

export const description =
  "A field for formatted text (Markdown): a **Tulis / Pratinjau** (write / preview) switch over the box, the count against its limit under it (n/limit, `CharCount`), and a one-line hint of the marks — `# judul · **tebal** · 1. langkah · [tautan](https://…)`. Pratinjau draws exactly what the reader will see, through the shared `Markdown` — raw HTML dropped, pictures as links. The box stops at the limit (`maxLength`), as every limited field does.";

// WRITING FORMATTED TEXT — first for an app's Cara pakai (apps-get-a-detail-page-an-icon-and-a-markdown-guide: *"Root
// writes it with a Tulis / Pratinjau (write / preview) switch and a one-line hint of the marks"*).
//
//   [ ✎ Tulis ] [ 👁 Pratinjau ]
//   ┌────────────────────────────────────────┐
//   │ # Pasang ekstensi                      │      Pratinjau: the same box's place, the text drawn by <Markdown>
//   │ 1. Unduh zip-nya …                     │      (its height kept, so the dialog does not jump)
//   └────────────────────────────────────────┘
//   # judul · **tebal** · 1. langkah · [tautan](https://…)          312/5000
//
// The limit is the field's, given by the caller (the proto's max_len), and the box stops there
// (a-limited-field-shows-its-count). The switch is the app's tab row (rose and bold when picked), small.
//
// Test ids, from `testId`: `<testId>-write` / `<testId>-preview` (the two tabs), `<testId>-input` (the box),
// `<testId>-rendered` (the preview), `<testId>-count`, `<testId>-hint`.
export function MarkdownEditor({
  value,
  onChange,
  max,
  placeholder,
  rows = 8,
  testId,
}: {
  value: string;
  onChange: (value: string) => void;
  /** The field's limit — the box stops there and the count says it. */
  max: number;
  placeholder?: string;
  rows?: number;
  testId: string;
}) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<"write" | "preview">("write");
  // The preview keeps the box's height: `rows` lines of the box's 20px plus its padding.
  const minH = `calc(${rows} * 1.25rem + 1rem)`;

  return (
    <Box w="full" minW="0" data-testid={testId} data-tab={tab}>
      <Tabs.Root value={tab} onValueChange={(e) => setTab(e.value as "write" | "preview")} size="sm" variant="line" lazyMount>
        <Tabs.List mb="2">
          <Tabs.Trigger value="write" data-testid={`${testId}-write`}>
            <Icon as={PenLine} boxSize="4" />
            {t("markdown.write")}
          </Tabs.Trigger>
          <Tabs.Trigger value="preview" data-testid={`${testId}-preview`}>
            <Icon as={Eye} boxSize="4" />
            {t("markdown.preview")}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="write" p="0">
          <Textarea
            rows={rows}
            value={value}
            maxLength={max}
            placeholder={placeholder}
            fontFamily="mono"
            fontSize="xs"
            data-testid={`${testId}-input`}
            onChange={(e) => onChange(e.target.value)}
          />
        </Tabs.Content>
        <Tabs.Content value="preview" p="0">
          <Box
            minH={minH}
            maxH="60dvh"
            overflowY="auto"
            borderWidth="1px"
            borderColor="border"
            rounded="l2"
            px="3"
            py="2"
            data-testid={`${testId}-rendered`}
          >
            {value.trim() === "" ? (
              <Text fontSize="sm" color="fg.muted" data-testid={`${testId}-empty`}>
                {t("markdown.previewEmpty")}
              </Text>
            ) : (
              <Markdown>{value}</Markdown>
            )}
          </Box>
        </Tabs.Content>
      </Tabs.Root>
      <Flex align="flex-start" justify="space-between" gap="3" mt="1">
        <Text fontSize="xs" color="fg.muted" fontFamily="mono" minW="0" wordBreak="break-word" data-testid={`${testId}-hint`}>
          {t("markdown.hint")}
        </Text>
        <CharCount value={value} max={max} testId={`${testId}-count`} />
      </Flex>
    </Box>
  );
}
