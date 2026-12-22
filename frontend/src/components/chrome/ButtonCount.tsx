import { Flex } from "@chakra-ui/react";

export const description =
  "How many things a button acts on, as a number in a circle after its label — *Sudah Diambil ③*, never *Tandai 3 Paket " +
  "Sudah Diambil* (a-button-says-its-act-and-counts-in-a-circle). Drawn inside the Button, after the words; nothing at 0.";

// THE COUNT IN A BUTTON — a circle on the button's own colour turned inside out, so it reads on a solid button in both
// modes. As wide as it is tall until the number needs more.
export function ButtonCount({ count, testId }: { count: number; testId?: string }) {
  if (count <= 0) return null;

  return (
    <Flex
      as="span"
      align="center"
      justify="center"
      minW="5"
      h="5"
      px="1.5"
      rounded="full"
      bg="bg"
      color="colorPalette.fg"
      fontSize="xs"
      fontWeight="bold"
      lineHeight="1"
      data-testid={testId}
    >
      {count}
    </Flex>
  );
}
