import { randomBytes } from "node:crypto";
import { Contract, JsonRpcProvider, Wallet, getAddress, keccak256, toUtf8Bytes } from "ethers";

const abi = [
  "function mintWithAttestation(address to, bytes32 submissionId, uint256 rewardAmount, uint256 nonce, uint256 deadline, bytes32 recordHash, bytes signature)",
];

const mintTypes = {
  Mint: [
    { name: "to", type: "address" },
    { name: "submissionId", type: "bytes32" },
    { name: "rewardAmount", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "recordHash", type: "bytes32" },
  ],
};

export type MintResult = { signature: string; txHash: string };

export async function mintApprovedReward(input: {
  to: string;
  submissionId: string;
  wei: string;
  action: string;
}): Promise<MintResult> {
  const tokenAddress = process.env.ECO_TOKEN_ADDRESS || "";
  const privateKey = process.env.PRIVATE_KEY || "";
  const rpcUrl = process.env.SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com";
  if (!tokenAddress || !privateKey) throw new Error("mint_not_configured");
  const provider = new JsonRpcProvider(rpcUrl);
  const network = await provider.getNetwork();
  if (network.chainId !== 11155111n) throw new Error("wrong_chain");
  const to = getAddress(input.to);
  const signer = new Wallet(privateKey, provider);
  const submission = keccak256(toUtf8Bytes(input.submissionId));
  const recordHash = keccak256(toUtf8Bytes(input.submissionId + ":" + input.action + ":" + input.wei));
  const nonce = BigInt("0x" + randomBytes(16).toString("hex"));
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
  const signature = await signer.signTypedData(
    { name: "Green Eco Token", version: "1", chainId: 11155111, verifyingContract: tokenAddress },
    mintTypes,
    { to, submissionId: submission, rewardAmount: BigInt(input.wei), nonce, deadline, recordHash },
  );
  const token = new Contract(tokenAddress, abi, signer);
  const tx = await token.mintWithAttestation(to, submission, BigInt(input.wei), nonce, deadline, recordHash, signature);
  const receipt = await tx.wait();
  if (!receipt || receipt.status !== 1) throw new Error("mint_reverted");
  return { signature, txHash: receipt.hash };
}
