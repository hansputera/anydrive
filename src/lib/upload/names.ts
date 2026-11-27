export function candidateName(name: string, index: number): string {
  if (index === 0) return name;
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return `${name} (${index})`;
  return `${name.slice(0, dot)} (${index})${name.slice(dot)}`;
}
