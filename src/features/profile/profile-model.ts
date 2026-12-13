export function isProfileId(slug: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug);
}

export type ProfileInput = { display_name: string; avatar_url: string; bio: string };

export function validateProfile({ display_name, avatar_url, bio }: ProfileInput) {
  const errors: Partial<Record<keyof ProfileInput, string>> = {};
  if (display_name.length < 1 || display_name.length > 100) {
    errors.display_name = "Display name must be 1 to 100 characters.";
  }
  if (avatar_url && (!URL.canParse(avatar_url) || !avatar_url.startsWith("https://") || avatar_url.length > 500)) {
    errors.avatar_url = "Avatar URL must be an https:// link of at most 500 characters.";
  }
  if (bio.length > 500) errors.bio = "Bio must be at most 500 characters.";
  return errors;
}
