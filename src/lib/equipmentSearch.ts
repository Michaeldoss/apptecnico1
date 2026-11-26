import { equipmentTypeLabels, type EquipmentType } from "@/types/equipment";

export function searchText(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
}

// Older technician profiles store their specialties as phrases rather than catalog IDs.
const aliases: Partial<Record<EquipmentType, string[]>> = {
  "eco-solvent": ["eco solvente", "ecosolvente"],
  "sublimation": ["impressora sublimatica", "impressoras sublimaticas", "plotter de sublimacao", "impressoras de sublimacao"],
  "sublimation-calander": ["calandra"],
  "thermal-press": ["prensa termica", "prensas termicas"],
  "dtf-textile": ["dtf textil", "dtf para tecido"],
  "dtf-uv": ["dtf uv", "uv dtf"],
  "dtf-carousel": ["carrossel dtf"],
  "cnc-co2": ["laser co2"],
  "cnc-router": ["router cnc"],
  "uv-flexible": ["uv flexivel"],
  "uv-flatbed": ["uv flatbed", "flatbed uv", "uv de mesa"],
  "laser-engraver": ["laser fiber"],
  "cutting": ["plotters de recorte"],
  "offset": ["offset"],
};

export function matchesEquipment(specialties: string[], equipment: EquipmentType) {
  const terms = [equipment, equipmentTypeLabels[equipment], ...(aliases[equipment] ?? [])]
    .map(term => " " + searchText(term) + " ");
  return specialties.some(specialty => {
    const phrase = " " + searchText(specialty) + " ";
    return terms.some(term => phrase.includes(term));
  });
}
