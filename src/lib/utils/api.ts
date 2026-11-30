import { PUBLIC_API_URL } from "$env/static/public";

export async function apiRequest<T>(
    endpoint: string,
    token: string,
    options: RequestInit = {}
): Promise<T> {
    const url = `${PUBLIC_API_URL}${endpoint}`;
    // console.log("URL:", url);
    // console.log("METHOD:", options.method);

    const res = await fetch(`${PUBLIC_API_URL}${endpoint}`, {
        ...options,
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
            ...options.headers
        }
    });

    if (!res.ok) {
        throw new Error(`Request failed: ${res.status}`);
    }

    return res.json();
}