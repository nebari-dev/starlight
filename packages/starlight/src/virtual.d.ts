declare module 'virtual:nebari/config' {
  export const logoHref: string | null;
  export const nav: Array<{ label: string; href: string }> | null;
  export const logo: { light: string; dark: string; alt: string } | null;
  export const copyPage: boolean;
  /** `file:` URL of the Astro project root, with a trailing slash. */
  export const projectRoot: string;
}

declare module 'virtual:nebari/components/CopyPage' {
  const CopyPage: typeof import('./components/CopyPage.astro').default;
  export default CopyPage;
}
