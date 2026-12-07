import { Rules, type Cfg, type Command, type Room, type SettlementTile, type SettlementTool } from "./classic.ts";
import { I18n, t } from "./i18n.ts";

const rooms: Room[] = ["hut", "store", "stair"];
const tools: Record<SettlementTool, [string, string]> = {
  dig: ["Dig channel", "Cut a channel in an empty tile, or deepen it for mining."],
  dam: ["Build dam", "Spend stone to stop water at a channel tile."],
  bridge: ["Build bridge", "Spend timber to span water while it keeps flowing."],
  "plant-crop": ["Sow crop", "Sow a marked bed. The crop grows on watered moves."],
  harvest: ["Harvest crop", "Pick a ripe crop from its bed."],
  "store-water": ["Store water", "Collect flowing water before the spring dries."],
  "release-water": ["Release water", "Spend two stored water at the dry spring to restore flow briefly."],
  mine: ["Mine stone", "Gather from a dug tile. Going deeper yields more stone and can uncover metal."],
  "mark-room": ["Mark room", "Mark the matching two-tile building as a working room."],
  stamp: ["Stamp blueprint", "Build the whole shape at once using the listed stock."],
  "helper-place": ["Ask helper to build", "Mark a tile for your helper to place the selected material in one move."],
  "helper-gather": ["Ask helper to gather", "Mark a tile where your helper should gather in one move."],
};

export type ToolCommand = Pick<Command, "option" | "block"> & { type: SettlementTool };

export function roomName(room: Room): string {
  return t("settle.room." + room, null, { hut: "Hut", store: "Store", stair: "Stair" }[room]);
}

export function toolLabel(cmd: ToolCommand): string {
  if (cmd.type === "stamp" && cmd.option) {
    const label = roomName(cmd.option);
    return t("settle.tool.stampNamed", { room: label }, `Stamp ${label}`);
  }
  if (cmd.type === "mark-room" && cmd.option) {
    const label = roomName(cmd.option);
    return t("settle.tool.markNamed", { room: label }, `Mark ${label}`);
  }
  if (cmd.type === "helper-place" && cmd.block) {
    const label = I18n.blockLabel(cmd.block);
    return t("settle.tool.helperNamed", { block: label }, `Helper: Place ${label}`);
  }
  return t("settle.tool." + cmd.type, null, tools[cmd.type][0]);
}

export function toolDetail(cmd: ToolCommand): string {
  return t("settle.toolDetail." + cmd.type, null, tools[cmd.type][1]);
}

export function toolChoices(cfg: Cfg): ToolCommand[] {
  if (!cfg.settlement) return [];
  return (cfg.settlement.tools ?? Rules.SETTLEMENT_TOOLS).flatMap((type): ToolCommand[] => {
    if (type === "stamp") return (cfg.settlement?.blueprints ?? rooms).map((option) => ({ type, option }));
    if (type === "mark-room") return (cfg.settlement?.blueprints ?? rooms).map((option) => ({ type, option }));
    if (type === "helper-place") return cfg.blocks.map((block) => ({ type, block }));
    return [{ type }];
  });
}

export function terrainText(tile: SettlementTile): string[] {
  const tokens: string[] = [];
  if (tile.spring) tokens.push(t("settle.tile.spring", null, "Spring"));
  if (tile.bed) tokens.push(t("settle.tile.bed", null, "Marked bed"));
  if (tile.wet) tokens.push(t("settle.tile.wet", null, "Water"));
  if (tile.depth) tokens.push(t("settle.tile.depth", { n: tile.depth }, `Depth ${tile.depth}`));
  if (tile.structure === "dam") tokens.push(t("settle.tile.dam", null, "Dam"));
  if (tile.structure === "bridge") tokens.push(t("settle.tile.bridge", null, "Bridge"));
  if (tile.crop) tokens.push(t("settle.tile.crop", { n: tile.crop.growth }, `Crop growth ${tile.crop.growth}`));
  if (tile.room) tokens.push(roomName(tile.room));
  if (tile.occupied) tokens.push(t("settle.tile.occupied", null, "Sheltered helper"));
  return tokens;
}

export function sameTool(a: ToolCommand | null, b: ToolCommand): boolean {
  return a?.type === b.type && a.option === b.option && a.block === b.block;
}
