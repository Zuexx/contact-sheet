export function cleanName(input: string): string | null {
  const name = input.trim();
  return name === "" ? null : name;
}
