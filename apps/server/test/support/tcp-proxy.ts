import { once } from 'node:events';
import { connect, createServer, type AddressInfo, type Socket } from 'node:net';

/**
 * - `forward`: pipe connections to the target.
 * - `refuse`: drop every connection as soon as it arrives.
 * - `hang`: accept connections but never answer.
 * - `stall`: like `hang`, but the open connections stay open and fall silent,
 *   so a query already on one of them is never answered.
 */
export type TcpProxyMode = 'forward' | 'refuse' | 'hang' | 'stall';

export type TcpProxy = {
  port: number;
  /**
   * Except for `stall`, also drops the open connections, which belong to the
   * previous mode.
   */
  setMode(mode: TcpProxyMode): void;
  close(): Promise<void>;
};

/** A local TCP proxy that can imitate a broken database. */
export async function startTcpProxy(target: {
  host: string;
  port: number;
}): Promise<TcpProxy> {
  const sockets = new Set<Socket>();
  let mode: TcpProxyMode = 'forward';

  const track = (socket: Socket): void => {
    sockets.add(socket);
    // Resets are expected here; 'close' always follows and does the cleanup.
    socket.on('error', () => undefined);
    socket.on('close', () => sockets.delete(socket));
  };

  const dropAll = (): void => {
    for (const socket of sockets) {
      socket.destroy();
    }
  };

  const server = createServer((client) => {
    track(client);

    if (mode === 'refuse') {
      client.destroy();
      return;
    }

    if (mode === 'hang' || mode === 'stall') {
      // Read and discard, so that the peer closing is noticed.
      client.resume();
      return;
    }

    const upstream = connect(target);
    track(upstream);
    client.on('close', () => upstream.destroy());
    upstream.on('close', () => client.destroy());
    client.pipe(upstream).pipe(client);
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');

  return {
    port: (server.address() as AddressInfo).port,
    setMode(next) {
      mode = next;
      if (next !== 'stall') {
        dropAll();
        return;
      }
      for (const socket of sockets) {
        // Stop piping, but keep reading so that the peer closing is noticed.
        socket.unpipe();
        socket.resume();
      }
    },
    async close() {
      const closed = once(server, 'close');
      server.close();
      dropAll();
      await closed;
    },
  };
}
