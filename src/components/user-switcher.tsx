"use client";

import { switchUser } from "@/app/actions";

type Option = { id: string; name: string; role: string; orgName: string };

export function UserSwitcher({ users, currentId }: { users: Option[]; currentId: string }) {
  const byOrg = Map.groupBy(users, (u) => u.orgName);
  return (
    <form action={switchUser} className="flex items-center gap-2 text-sm">
      <label htmlFor="userId" className="text-zinc-500">
        Acting as
      </label>
      <select
        id="userId"
        name="userId"
        defaultValue={currentId}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded-md border border-zinc-300 bg-white px-2 py-1"
      >
        {[...byOrg].map(([org, members]) => (
          <optgroup key={org} label={org}>
            {members.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role})
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </form>
  );
}
