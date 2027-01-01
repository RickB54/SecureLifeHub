import { createClient, SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

console.log("Supabase Config Check:", {
    urlLength: supabaseUrl ? supabaseUrl.length : 0,
    keyLength: supabaseAnonKey ? supabaseAnonKey.length : 0,
    urlStart: supabaseUrl ? supabaseUrl.substring(0, 15) : 'N/A'
})

if (!supabaseUrl || !supabaseAnonKey) {
    console.warn('Missing Supabase environment variables')
}

// Implement a singleton pattern on globalThis to prevent multiple instances and simultaneous token refreshes during Fast Refresh
const globalForSupabase = globalThis as unknown as {
    __slhSupabase?: SupabaseClient;
    __slhRecordEgressBytes?: (bytes: number) => void;
    __slhRecordAppEgressBytes?: (bytes: number, url: string) => void;
    __slhRecordAppWrite?: (url: string) => void;
};

// Lightweight optional fetch wrapper for client-side egress estimation (no-op unless enabled)
const trackedFetch: typeof fetch = async (input, init) => {
    const res = await fetch(input, init);
    const recorder = globalForSupabase.__slhRecordEgressBytes;
    const appRecorder = globalForSupabase.__slhRecordAppEgressBytes;
    const writeRecorder = globalForSupabase.__slhRecordAppWrite;
    if (recorder || appRecorder || writeRecorder) {
        try {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
            const method = String(init?.method || (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET')).toUpperCase();
            if (writeRecorder && res.ok && (method === 'POST' || method === 'PATCH' || method === 'PUT') && url.includes('/rest/v1/') && !url.includes('/rest/v1/rpc/')) {
                writeRecorder(url);
            }
            const lenHeader = res.headers.get('content-length');
            const parsed = lenHeader ? Number(lenHeader) : 0;
            if (parsed > 0 && Number.isFinite(parsed)) {
                recorder?.(parsed);
                appRecorder?.(parsed, url);
            } else if (res.body && typeof res.clone === 'function') {
                res.clone().arrayBuffer().then((buf) => {
                    if (buf.byteLength > 0) {
                        recorder?.(buf.byteLength);
                        appRecorder?.(buf.byteLength, url);
                    }
                }).catch(() => {});
            }
        } catch {}
    }
    return res;
};

export const supabase = globalForSupabase.__slhSupabase || createClient(
    supabaseUrl || '',
    supabaseAnonKey || '',
    {
        auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
        },
        global: {
            fetch: trackedFetch,
        },
    }
);

if (process.env.NODE_ENV !== 'production') globalForSupabase.__slhSupabase = supabase;
