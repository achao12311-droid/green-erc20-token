import { JsonRpcProvider, id, zeroPadValue } from "ethers";

const transferTopic = id("Transfer(address,address,uint256)");

export async function verifyEcoTransfer(input: {
  rpcUrl: string;
  token: string;
  treasury: string;
  from: string;
  wei: string;
  txHash: string;
}): Promise<boolean> {
  const provider = new JsonRpcProvider(input.rpcUrl);
  const network = await provider.getNetwork();
  if (network.chainId !== 11155111n) return false;
  const receipt = await provider.getTransactionReceipt(input.txHash);
  if (!receipt || receipt.status !== 1) return false;
  const fromTopic = zeroPadValue(input.from, 32).toLowerCase();
  const toTopic = zeroPadValue(input.treasury, 32).toLowerCase();
  const needed = BigInt(input.wei);
  return receipt.logs.some((log) => {
    if (log.address.toLowerCase() !== input.token.toLowerCase()) return false;
    if (log.topics[0] !== transferTopic) return false;
    if ((log.topics[1] || "").toLowerCase() !== fromTopic) return false;
    if ((log.topics[2] || "").toLowerCase() !== toTopic) return false;
    return BigInt(log.data) >= needed;
  });
}
