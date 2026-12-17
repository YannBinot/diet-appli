import { useEffect, useState } from 'react';
import { subscribeToast } from './toastBus';

export function Toast() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => subscribeToast(setMsg), []);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}
