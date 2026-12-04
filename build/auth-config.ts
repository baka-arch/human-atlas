// Only explicitly validated public settings enter the Vite define map.
export function pilotConfig(env: NodeJS.ProcessEnv) {
  const project = env.ATLAS_SUPABASE_URL;
  const key = env.ATLAS_SUPABASE_PUBLISHABLE_KEY;
  const host = env.ATLAS_AUTH_HOST;
  if (!project && !key && !host) return null;
  if (!project || !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(project) ||
      !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key) ||
      !host || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) {
    throw new Error('Invalid public pilot configuration. Supply the project HTTPS origin, publishable key and callback hostname.');
  }
  return {project, key, host};
}
