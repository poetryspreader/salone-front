import { PUBLIC_API_URL } from "$env/static/public";
import { apiRequest } from "$lib/utils/api";

export type Worker = {
    _id: string;
    name: string;
    surname: string;
    role: string
    baseCoefficient: number;
    active?: boolean;
};

// роли, которые не участвуют в общих чаевых и не показываются в Staff
export const NON_TIPS_ROLES = ["shibui"];

export function isTipsWorker(worker: Worker) {
    return !NON_TIPS_ROLES.includes(worker.role);
}

export const workersState = $state({
    workers: [] as Worker[],
    loaded: false,
    archived: [] as Worker[],

    addWorker(worker: Worker) {
        this.workers.push(worker);
    },

    updateWorker(workerId: string, data: Partial<Worker>) {
        this.workers = this.workers.map(worker =>
            worker._id === workerId
                ? { ...worker, ...data }
                : worker
        );
    },

    removeWorker(workerId: string) {
        this.workers = this.workers.filter(
            worker => worker._id !== workerId
        );
    }
});

export async function getWorkers(token: string) {
    if (workersState.loaded) return;

    try {
        const res = await fetch(`${PUBLIC_API_URL}/api/workers`, {
            headers: {
                Authorization: `Bearer ${token}`
            }
        });

        if (!res.ok) {
            throw new Error(`HTTP error: ${res.status}`);
        }

        workersState.workers = await res.json();
        workersState.loaded = true;

    } catch (error) {
        console.error("Failed to load workers:", error);
    }
}

export async function createWorker(
    workerData: Omit<Worker, "_id">,
    token: string
) {
    const createdWorker = await apiRequest<Worker>(
        "/api/workers",
        token,
        {
            method: "POST",
            body: JSON.stringify(workerData)
        }
    );

    workersState.addWorker(createdWorker);
}

export async function editWorker(
    workerId: string,
    data: Partial<Worker>,
    token: string
) {
    const updatedWorker = await apiRequest<Worker>(
        `/api/workers/${workerId}`,
        token,
        {
            method: "PATCH",
            body: JSON.stringify(data)
        }
    );

    workersState.updateWorker(workerId, updatedWorker);
}

export async function deleteWorker(
    workerId: string,
    token: string
) {
    await apiRequest<Worker>(
        `/api/workers/${workerId}`,
        token,
        {
            method: "DELETE"
        }
    );

    const archivedWorker = workersState.workers.find(w => w._id === workerId);
    workersState.removeWorker(workerId);
    if (archivedWorker) {
        workersState.archived = [...workersState.archived, { ...archivedWorker, active: false }];
    }
}

export async function getArchivedWorkers(token: string) {
    workersState.archived = await apiRequest<Worker[]>(
        "/api/workers?archived=1",
        token
    );
}

export async function restoreWorker(
    workerId: string,
    token: string
) {
    const restored = await apiRequest<Worker>(
        `/api/workers/${workerId}/restore`,
        token,
        {
            method: "POST"
        }
    );

    workersState.archived = workersState.archived.filter(w => w._id !== workerId);
    workersState.addWorker(restored);
}
