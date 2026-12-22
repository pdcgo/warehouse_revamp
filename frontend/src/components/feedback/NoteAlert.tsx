import type { ReactNode } from "react";
import { Alert, Icon } from "@chakra-ui/react";
import { NotebookText } from "lucide-react";

export const description =
  "A note somebody left for whoever reads this page, read in place: a grey alert, the note icon at its top, whose note " +
  "it is as the title, the note whole under it (a-single-note-is-a-grey-alert-over-the-lines). For a note that is " +
  "ONE and cannot be added to — a list of notes that grows keeps its own section.";

export function NoteAlert({ title, children, testId }: { title: string; children: ReactNode; testId?: string }) {
  return (
    <Alert.Root status="neutral" bg="bg.muted" color="fg" alignItems="flex-start" data-testid={testId}>
      <Alert.Indicator color="fg.muted">
        <Icon as={NotebookText} />
      </Alert.Indicator>
      <Alert.Content>
        <Alert.Title fontWeight="bold">{title}</Alert.Title>
        <Alert.Description color="fg" whiteSpace="pre-wrap" wordBreak="break-word">
          {children}
        </Alert.Description>
      </Alert.Content>
    </Alert.Root>
  );
}
