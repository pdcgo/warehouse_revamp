import { UserItem } from "../../components/entity/UserItem";
import { useAuth } from "../../features/auth/AuthContext";
import { useTeam } from "../../features/team/TeamContext";
// The app's own read of the signed-in person (ProfileDetail) — reused as it is, from the profile page's folder.
import { useProfileDetail } from "../../pages/profile/queries";

// WHO IS SIGNED IN, as the app shows a person (UserItem) — the profile once it answers, the session's username until
// then; their role in the extension's current team. The popup's *Signed in* and the panel's Settings → Account both
// draw it, so the two never disagree. Inside AuthProvider and ExtensionTeamProvider, signed in.
export function SignedInPerson() {
  const { identity } = useAuth();
  const { current } = useTeam();
  const profile = useProfileDetail({ identityId: identity?.identityId });

  const person = profile.data ?? { name: "", username: identity?.username ?? "", avatarUrl: "" };

  return <UserItem user={person} role={current?.role} teamType={current?.teamType} />;
}
