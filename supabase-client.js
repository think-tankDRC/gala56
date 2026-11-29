(() => {
  const { url = '', publishableKey = '' } = window.galaSupabaseConfig || {};
  if (!url.trim() || !publishableKey.trim().startsWith('sb_publishable_')) return;
  const dashboard = document.currentScript?.hasAttribute('data-dashboard') ?? false;

  let clientPromise;
  window.getGalaSupabase = () => {
    clientPromise ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';
      script.onload = () => {
        try {
          resolve(window.supabase.createClient(url.trim(), publishableKey.trim(), {
            auth: { detectSessionInUrl: false, persistSession: dashboard, autoRefreshToken: dashboard }
          }));
        } catch (error) {
          reject(error);
        }
      };
      script.onerror = () => reject(new Error('Impossible de charger le client Supabase.'));
      document.head.append(script);
    }).catch(error => {
      clientPromise = undefined;
      throw error;
    });
    return clientPromise;
  };
})();
