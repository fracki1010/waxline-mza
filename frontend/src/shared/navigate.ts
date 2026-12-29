// Its own function so tests can replace it: jsdom cannot navigate.
export function goTo(path: string): void {
  location.replace(path);
}
