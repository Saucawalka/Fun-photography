import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

export function useFetch(url) {
  const [state, setState] = useState({ data: null, error: '', loading: Boolean(url) });
  const latest = useRef(0);
  const reload = useCallback(async () => {
    if (!url) return;
    const run = ++latest.current;
    try {
      const { data } = await api.get(url);
      if (run === latest.current) setState({ data, error: '', loading: false });
    } catch (err) {
      if (run === latest.current) setState((s) => ({ ...s, error: err.userMessage, loading: false }));
    }
  }, [url]);
  useEffect(() => { setState({ data: null, error: '', loading: Boolean(url) }); reload(); }, [url, reload]);
  return { ...state, reload };
}

export function useMeta(title, description, studio) {
  useEffect(() => {
    document.title = studio ? `${title} | ${studio}` : title;
    const set = (selector, value) => value && document.querySelector(selector)?.setAttribute('content', value);
    set('meta[name="description"]', description);
    set('meta[property="og:title"]', document.title);
    set('meta[property="og:description"]', description);
  }, [title, description, studio]);
}

export const useReducedMotion = () => {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setReduced(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return reduced;
};
