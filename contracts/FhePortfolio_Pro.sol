pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FhePortfolio_Pro is ZamaEthereumConfig {
    
    struct PortfolioData {
        string portfolioId;             
        euint32 encryptedRiskScore;     
        uint256 publicValue1;           
        uint256 publicValue2;           
        string description;             
        address creator;                
        uint256 timestamp;              
        uint32 decryptedRiskScore;      
        bool isVerified;                
    }
    

    mapping(string => PortfolioData) public portfolioData;
    
    string[] public portfolioIds;
    
    event PortfolioDataCreated(string indexed portfolioId, address indexed creator);
    event DecryptionVerified(string indexed portfolioId, uint32 decryptedRiskScore);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createPortfolioData(
        string calldata portfolioId,
        string calldata name,
        externalEuint32 encryptedRiskScore,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        require(bytes(portfolioData[portfolioId].portfolioId).length == 0, "Portfolio data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedRiskScore, inputProof)), "Invalid encrypted input");
        
        portfolioData[portfolioId] = PortfolioData({
            portfolioId: portfolioId,
            encryptedRiskScore: FHE.fromExternal(encryptedRiskScore, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedRiskScore: 0,
            isVerified: false
        });
        
        FHE.allowThis(portfolioData[portfolioId].encryptedRiskScore);
        
        FHE.makePubliclyDecryptable(portfolioData[portfolioId].encryptedRiskScore);
        
        portfolioIds.push(portfolioId);
        
        emit PortfolioDataCreated(portfolioId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata portfolioId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(portfolioData[portfolioId].portfolioId).length > 0, "Portfolio data does not exist");
        require(!portfolioData[portfolioId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(portfolioData[portfolioId].encryptedRiskScore);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        portfolioData[portfolioId].decryptedRiskScore = decodedValue;
        portfolioData[portfolioId].isVerified = true;
        
        emit DecryptionVerified(portfolioId, decodedValue);
    }
    
    function getEncryptedRiskScore(string calldata portfolioId) external view returns (euint32) {
        require(bytes(portfolioData[portfolioId].portfolioId).length > 0, "Portfolio data does not exist");
        return portfolioData[portfolioId].encryptedRiskScore;
    }
    
    function getPortfolioData(string calldata portfolioId) external view returns (
        string memory portfolioId_,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address creator,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedRiskScore
    ) {
        require(bytes(portfolioData[portfolioId].portfolioId).length > 0, "Portfolio data does not exist");
        PortfolioData storage data = portfolioData[portfolioId];
        
        return (
            data.portfolioId,
            data.publicValue1,
            data.publicValue2,
            data.description,
            data.creator,
            data.timestamp,
            data.isVerified,
            data.decryptedRiskScore
        );
    }
    
    function getAllPortfolioIds() external view returns (string[] memory) {
        return portfolioIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}