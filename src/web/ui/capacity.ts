// Keep the local editor and placement limits aligned with nb::maxSquadMembers.
export const maxSquadMembers = 32
export const squadLimit = 26
export const storedSlotLimit = 256
export const minimumSlotCount = 5
export const regularSlots = 12
export function visibleSlots(count:number) {
  return Math.min(maxSquadMembers,Math.max(regularSlots,count+1))
}
