import { startMockGuardianServer } from "./contracts/mock-guardian-server";

async function main() {
  const port = Number(process.env.MOCK_CONTRACT_PORT ?? "3212");
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error("Invalid local mock port.");
  const mock = await startMockGuardianServer({ port });
  console.log(`Guardian synthetic contract mock: ${mock.origin}/api/v1`);
  const stop = async () => {
    await mock.close();
    process.exitCode = 0;
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
}

void main().catch(error => {
  console.error(error instanceof Error ? error.message : "Cannot start the synthetic contract mock.");
  process.exitCode = 1;
});
