import { Alert, Group, Loader, ScrollArea, Stack, Text } from "@mantine/core";
import {
  permissionChanges,
  type MarketplacePlugin,
  type PluginChanges,
  type ToolChange,
} from "@mcp-cli/core";
import { t, useLocale } from "./i18n";
import { usePluginChanges } from "./queries";

type Kind = "added" | "removed" | "changed";
const marks: Record<Kind, { mark: string; color: string }> = {
  added: { mark: "+", color: "teal" },
  removed: { mark: "−", color: "red" },
  changed: { mark: "~", color: "yellow" },
};
type Row = { kind: Kind; text: string; detail?: string };

const Rows = ({ rows }: { rows: Row[] }) => (
  <Stack gap={2}>
    {rows.map((row) => (
      <Group key={`${row.kind}:${row.text}`} gap="xs" wrap="nowrap" align="baseline">
        <Text size="sm" ff="monospace" c={marks[row.kind].color} w={12}>
          {marks[row.kind].mark}
        </Text>
        <Text size="sm" ff="monospace" style={{ wordBreak: "break-all" }}>
          {row.text}
        </Text>
        {row.detail && (
          <Text size="xs" c="dimmed" truncate>
            {row.detail}
          </Text>
        )}
      </Group>
    ))}
  </Stack>
);

const permissionRows = (plugin: MarketplacePlugin): Row[] => {
  if (!plugin.installedPermissions) return [];
  const changes = permissionChanges(plugin.installedPermissions, plugin.permissions);
  const list = (label: string, values: PluginChanges["permissions"]["network"]): Row[] => [
    ...values.added.map((text): Row => ({ kind: "added", text: `${label} ${text}` })),
    ...values.removed.map((text): Row => ({ kind: "removed", text: `${label} ${text}` })),
  ];
  const local: Row[] =
    changes.localCode === undefined
      ? []
      : [{ kind: changes.localCode ? "added" : "removed", text: t("로컬 코드 실행") }];
  return [
    ...local,
    ...list(t("네트워크:"), changes.network),
    ...list(t("파일 접근:"), changes.filesystem),
  ];
};

const toolRows = (tools: PluginChanges["tools"]): Row[] =>
  (["added", "removed", "changed"] as const).flatMap((kind) =>
    tools[kind].map((tool: ToolChange) => ({ kind, text: tool.name, detail: tool.title })),
  );

const ToolSection = ({ plugin }: { plugin: MarketplacePlugin }) => {
  const changes = usePluginChanges(plugin.key);
  if (changes.isPending)
    return (
      <Group gap="xs">
        <Loader size="xs" />
        <Text size="sm" c="dimmed">
          {t("변경 내역을 확인하는 중입니다.")}
        </Text>
      </Group>
    );
  if (changes.isError)
    return (
      <Alert color="gray">
        {t("변경 내역을 확인하지 못했습니다: {message}", { message: changes.error.message })}
      </Alert>
    );
  const { tools } = changes.data;
  const rows = toolRows(tools);
  return (
    <Stack gap={4}>
      <Text size="sm" fw={500}>
        {rows.length
          ? t("도구 변경: 추가 {added}, 삭제 {removed}, 변경 {changed}", {
              added: tools.added.length,
              removed: tools.removed.length,
              changed: tools.changed.length,
            })
          : t("도구 변경 없음")}
      </Text>
      {rows.length > 0 && (
        <ScrollArea.Autosize mah={220} type="auto">
          <Rows rows={rows} />
        </ScrollArea.Autosize>
      )}
    </Stack>
  );
};

export const PluginUpdateChanges = ({ plugin }: { plugin: MarketplacePlugin }) => {
  useLocale();
  const from = plugin.installedVersion ?? plugin.version;
  const permissions = permissionRows(plugin);
  return (
    <Stack gap="sm">
      <Text size="sm">
        {t("버전")}:{" "}
        {from === plugin.version
          ? t("{version} (새 빌드)", { version: plugin.version })
          : `${from} → ${plugin.version}`}
      </Text>
      <Stack gap={4}>
        <Text size="sm" fw={500}>
          {permissions.length ? t("권한 변경") : t("권한 변경 없음")}
        </Text>
        {permissions.length > 0 && <Rows rows={permissions} />}
      </Stack>
      <ToolSection plugin={plugin} />
      <Text size="xs" c="dimmed">
        {t("도구 정의만 비교합니다. 플러그인 코드의 변경은 표시하지 않습니다.")}
      </Text>
    </Stack>
  );
};
