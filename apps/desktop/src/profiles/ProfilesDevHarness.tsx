import { useProfiles } from "./useProfiles";
import { ProfilesPanel } from "./ProfilesPanel";

/**
 * Dev-only harness for the Profiles panel (reachable at /profiles in dev). `useProfiles()` is
 * lifted in the real app (App.tsx) so the Workspace's G-code and Send tabs see the same
 * selection; here it's just the one consumer. Not part of the production bundle.
 */
export function ProfilesDevHarness() {
  const [state, actions] = useProfiles();
  return <ProfilesPanel state={state} actions={actions} />;
}
