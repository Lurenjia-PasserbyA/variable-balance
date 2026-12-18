export function blockLetter(index: number): string {
  return String.fromCharCode(65 + (index % 26));
}