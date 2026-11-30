import { lead, renderHits, renderProps } from "../../../plugins/mantine/src/render";
import { decodeDoc, decodeProps } from "../../../plugins/mantine/src/shapes";
import { equal } from "./contract";
import type { RuntimeCase } from "./contract";

const item = { id: "core-button", name: "Button", kind: "component", package: "@mantine/core" };

export const mantineOutputCases: RuntimeCase[] = [
  {
    name: "Mantine search rows keep the ref and a prose lead without code or link targets",
    run: () => {
      equal(
        lead("Use [Input](https://mantine.dev/core/input) props to set it up. More text."),
        "Use Input props to set it up.",
      );
      equal(lead("```tsx\nimport { Button } from '@mantine/core';\n```"), undefined);
      equal(
        renderHits([
          {
            ...item,
            section: "loading-state",
            heading: "Loading state",
            snippet: "Set `loading` to show a 로더 overlay.",
          },
        ]),
        "1. core-button#loading-state  Button › Loading state  [component]\n   Set `loading` to show a 로더 overlay.",
      );
    },
  },
  {
    name: "Mantine decoders group props by source and reject unknown modes",
    run: () => {
      const props = decodeProps({
        item,
        kind: "props",
        props: [
          {
            name: "size",
            required: false,
            defaultValue: "'sm'",
            description: "<code>height</code>",
            type: { name: "ButtonSize" },
            sourceComponent: "Button",
          },
        ],
      });
      equal(renderProps(props, false), "props (Button):\n  size: ButtonSize = 'sm' — `height`");
      let message = "";
      try {
        decodeDoc({ item, mode: "preview" });
      } catch (error) {
        message = error instanceof Error ? error.message : "";
      }
      equal(message, 'get_item_doc.mode: expected a known mode, got "preview"');
    },
  },
];
