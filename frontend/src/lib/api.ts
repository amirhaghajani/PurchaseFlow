import "server-only";

const API_URL = process.env.API_URL;

export interface HealthResponse{
    status: string;
}

export async function getHealth(): Promise<HealthResponse>{
    if(!API_URL){
        throw new Error("API_URL is not configured");
    }

    const response = await fetch(`${API_URL}/health`, {
        cache: 'no-store'
    });

    if(!response.ok){
        throw new Error(`API request failed: ${response.status}`);
    }

    return response.json();
}