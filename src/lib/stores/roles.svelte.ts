import { apiRequest } from "$lib/utils/api";

export const rolesState = $state({
    roles: [] as string[],
    loaded: false
});

export async function getRoles(token: string) {
    if (rolesState.loaded) return;

    rolesState.roles = await apiRequest<string[]>(
        "/api/roles",
        token
    );

    rolesState.loaded = true;
}