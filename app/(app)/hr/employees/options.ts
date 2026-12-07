type Person = { id: string; code: string; firstNameTh: string; lastNameTh: string };

export const personLabel = (person: Person) => `${person.code} ${person.firstNameTh} ${person.lastNameTh}`;

export function toFormOptions(options: { departments: { id: string; name: string }[]; managers: Person[] }) {
  return {
    departments: options.departments,
    managers: options.managers.map((manager) => ({ id: manager.id, label: personLabel(manager) })),
  };
}
