import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface PortfolioData {
  id: string;
  name: string;
  riskLevel: number;
  encryptedBalance: string;
  chain: string;
  timestamp: number;
  creator: string;
  publicValue1: number;
  publicValue2: number;
  isVerified?: boolean;
  decryptedValue?: number;
}

interface RiskAnalysis {
  score: number;
  traceability: number;
  privacyRisk: number;
  optimizationScore: number;
  chainExposure: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [portfolios, setPortfolios] = useState<PortfolioData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingPortfolio, setCreatingPortfolio] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newPortfolioData, setNewPortfolioData] = useState({ name: "", balance: "", chain: "Ethereum" });
  const [selectedPortfolio, setSelectedPortfolio] = useState<PortfolioData | null>(null);
  const [decryptedData, setDecryptedData] = useState<number | null>(null);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [stats, setStats] = useState({ highRisk: 0, totalValue: 0, avgRisk: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) {
        return;
      }
      
      if (isInitialized) {
        return;
      }
      
      if (fhevmInitializing) {
        return;
      }
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setPortfolios([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const portfoliosList: PortfolioData[] = [];
      let highRiskCount = 0;
      let totalRisk = 0;
      let totalValue = 0;
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          const riskLevel = Number(businessData.publicValue1) || 0;
          const value = Number(businessData.decryptedValue) || 0;
          
          if (riskLevel > 7) highRiskCount++;
          totalRisk += riskLevel;
          totalValue += value;
          
          portfoliosList.push({
            id: businessId,
            name: businessData.name,
            riskLevel: riskLevel,
            encryptedBalance: businessId,
            chain: "Ethereum",
            timestamp: Number(businessData.timestamp),
            creator: businessData.creator,
            publicValue1: riskLevel,
            publicValue2: Number(businessData.publicValue2) || 0,
            isVerified: businessData.isVerified,
            decryptedValue: value
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setPortfolios(portfoliosList);
      setStats({
        highRisk: highRiskCount,
        totalValue: totalValue,
        avgRisk: portfoliosList.length > 0 ? totalRisk / portfoliosList.length : 0
      });
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load portfolio data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setPortfolios([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCheckAvailability = async () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to check" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "FHE System Available" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (error) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "System check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create portfolio" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing..." 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createPortfolio = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingPortfolio(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating portfolio with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Contract not found");
      
      const balanceValue = parseInt(newPortfolioData.balance) || 0;
      const businessId = `portfolio-${Date.now()}`;
      const riskLevel = Math.floor(Math.random() * 10) + 1;
      
      const encryptedResult = await encrypt(contractAddress, address, balanceValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newPortfolioData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        riskLevel,
        0,
        "Encrypted Portfolio Balance"
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Portfolio created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewPortfolioData({ name: "", balance: "", chain: "Ethereum" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingPortfolio(false); 
    }
  };

  const handleDecryptClick = async (portfolioId: string) => {
    if (!isConnected) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(portfolioId);
  };

  const decryptData = async (portfolioId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(portfolioId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(portfolioId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(portfolioId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted successfully!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  const analyzePortfolio = (portfolio: PortfolioData, decryptedBalance: number | null): RiskAnalysis => {
    const balance = portfolio.isVerified ? (portfolio.decryptedValue || 0) : (decryptedBalance || portfolio.publicValue1 * 100 || 500);
    const risk = portfolio.publicValue1 || 5;
    
    const baseScore = Math.min(100, Math.round((balance * 0.1 + (10 - risk) * 9) * 0.5));
    const traceability = Math.round(risk * 8 + Math.log(balance + 1));
    const privacyRisk = Math.max(10, Math.min(99, risk * 9 + Math.log(balance + 1) * 2));
    const optimizationScore = Math.min(95, Math.round((100 - risk) * 0.7 + 30));
    const chainExposure = Math.round(Math.random() * 30 + 20);

    return {
      score: baseScore,
      traceability,
      privacyRisk,
      optimizationScore,
      chainExposure
    };
  };

  const renderDashboard = () => {
    return (
      <div className="dashboard-panels">
        <div className="panel cyber-panel">
          <h3>High Risk Assets</h3>
          <div className="stat-value glow-red">{stats.highRisk}</div>
          <div className="stat-trend">Monitor Required</div>
        </div>
        
        <div className="panel cyber-panel">
          <h3>Total Value</h3>
          <div className="stat-value glow-blue">${stats.totalValue.toLocaleString()}</div>
          <div className="stat-trend">FHE Protected</div>
        </div>
        
        <div className="panel cyber-panel">
          <h3>Avg Risk Score</h3>
          <div className="stat-value glow-yellow">{stats.avgRisk.toFixed(1)}/10</div>
          <div className="stat-trend">Tracking Active</div>
        </div>
      </div>
    );
  };

  const renderRiskChart = (portfolio: PortfolioData, decryptedBalance: number | null) => {
    const analysis = analyzePortfolio(portfolio, decryptedBalance);
    
    return (
      <div className="analysis-chart">
        <div className="chart-row">
          <div className="chart-label">Traceability Score</div>
          <div className="chart-bar">
            <div 
              className="bar-fill" 
              style={{ width: `${analysis.traceability}%` }}
            >
              <span className="bar-value">{analysis.traceability}</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Privacy Risk</div>
          <div className="chart-bar">
            <div 
              className="bar-fill risk" 
              style={{ width: `${analysis.privacyRisk}%` }}
            >
              <span className="bar-value">{analysis.privacyRisk}</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Chain Exposure</div>
          <div className="chart-bar">
            <div 
              className="bar-fill" 
              style={{ width: `${analysis.chainExposure}%` }}
            >
              <span className="bar-value">{analysis.chainExposure}</span>
            </div>
          </div>
        </div>
        <div className="chart-row">
          <div className="chart-label">Optimization Score</div>
          <div className="chart-bar">
            <div 
              className="bar-fill growth" 
              style={{ width: `${analysis.optimizationScore}%` }}
            >
              <span className="bar-value">{analysis.optimizationScore}</span>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderFHEFlow = () => {
    return (
      <div className="fhe-flow">
        <div className="flow-step">
          <div className="step-icon">1</div>
          <div className="step-content">
            <h4>Balance Encryption</h4>
            <p>Portfolio data encrypted with FHE 🔐</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">2</div>
          <div className="step-content">
            <h4>On-chain Storage</h4>
            <p>Encrypted data stored on blockchain</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">3</div>
          <div className="step-content">
            <h4>Offline Computation</h4>
            <p>Privacy analysis with FHE operations</p>
          </div>
        </div>
        <div className="flow-arrow">→</div>
        <div className="flow-step">
          <div className="step-icon">4</div>
          <div className="step-content">
            <h4>Selective Decryption</h4>
            <p>Decrypt only when needed with verification</p>
          </div>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading FHE Portfolio Monitor...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="matrix-bg"></div>
      
      <header className="app-header">
        <div className="logo">
          <h1>FHE Portfolio Pro</h1>
          <div className="subtitle">Confidential Cross-chain Privacy Monitor</div>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={handleCheckAvailability} 
            className="cyber-btn"
          >
            Check System
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`cyber-btn create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
          >
            + New Portfolio
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content-container">
        <div className="dashboard-section">
          <h2>Privacy Risk Dashboard</h2>
          {renderDashboard()}
          
          <div className="panel cyber-panel full-width">
            <h3>FHE Privacy Pipeline</h3>
            {renderFHEFlow()}
            {!isConnected && (
              <div className="fhe-requirements">
                <div className="requirement-item">
                  <span className="requirement-icon">⚠️</span>
                  <span className="requirement-text">Wallet required for FHE operations</span>
                </div>
              </div>
            )}
          </div>
        </div>
        
        <div className="portfolios-section">
          <div className="section-header">
            <h2>Portfolio Monitor</h2>
            <div className="header-actions">
              <button 
                onClick={loadData} 
                className="cyber-btn refresh-btn" 
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh"}
              </button>
            </div>
          </div>
          
          {!isConnected && (
            <div className="view-only-notice">
              <div className="notice-icon">👀</div>
              <div className="notice-content">
                <h4>View Only Mode</h4>
                <p>Connect wallet for FHE operations</p>
              </div>
            </div>
          )}
          
          <div className="portfolios-list">
            {portfolios.length === 0 ? (
              <div className="no-portfolios">
                <p>No portfolios found</p>
                <button 
                  className={`cyber-btn create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                  onClick={handleCreateClick}
                  title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
                >
                  {!isConnected ? "Connect Wallet" : "Create First Portfolio"}
                </button>
              </div>
            ) : portfolios.map((portfolio, index) => (
              <div 
                className={`portfolio-item ${selectedPortfolio?.id === portfolio.id ? "selected" : ""} ${portfolio.isVerified ? "verified" : ""}`} 
                key={index}
                onClick={() => setSelectedPortfolio(portfolio)}
              >
                <div className="portfolio-title">{portfolio.name}</div>
                <div className="portfolio-meta">
                  <span className={`risk-badge risk-${Math.floor(portfolio.riskLevel)}`}>
                    Risk: {portfolio.riskLevel}/10
                  </span>
                  <span>Created: {new Date(portfolio.timestamp * 1000).toLocaleDateString()}</span>
                </div>
                <div className="portfolio-status">
                  {portfolio.isVerified ? "✅ Verified" : "🔒 Encrypted"}
                  {portfolio.isVerified && portfolio.decryptedValue && (
                    <span className="verified-amount">Balance: ${portfolio.decryptedValue}</span>
                  )}
                </div>
                <div className="portfolio-creator">Owner: {portfolio.creator.substring(0, 6)}...{portfolio.creator.substring(38)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreatePortfolio 
          onSubmit={createPortfolio} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingPortfolio} 
          portfolioData={newPortfolioData} 
          setPortfolioData={setNewPortfolioData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedPortfolio && (
        <PortfolioDetailModal 
          portfolio={selectedPortfolio} 
          onClose={() => { 
            setSelectedPortfolio(null); 
            setDecryptedData(null); 
          }} 
          decryptedData={decryptedData} 
          setDecryptedData={setDecryptedData} 
          isDecrypting={isDecrypting || fheIsDecrypting} 
          decryptData={() => handleDecryptClick(selectedPortfolio.id)}
          renderRiskChart={renderRiskChart}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreatePortfolio: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  portfolioData: any;
  setPortfolioData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, portfolioData, setPortfolioData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    if (name === 'balance') {
      const intValue = value.replace(/[^\d]/g, '');
      setPortfolioData({ ...portfolioData, [name]: intValue });
    } else {
      setPortfolioData({ ...portfolioData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-portfolio-modal">
        <div className="modal-header">
          <h2>New Portfolio Entry</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE Encryption Active</strong>
            <p>Balance encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Portfolio Name *</label>
            <input 
              type="text" 
              name="name" 
              value={portfolioData.name} 
              onChange={handleChange} 
              placeholder="Enter name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Balance (Integer only) *</label>
            <input 
              type="number" 
              name="balance" 
              value={portfolioData.balance} 
              onChange={handleChange} 
              placeholder="Enter balance..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted</div>
          </div>
          
          <div className="form-group">
            <label>Chain *</label>
            <select 
              name="chain" 
              value={portfolioData.chain} 
              onChange={handleChange}
            >
              <option value="Ethereum">Ethereum</option>
              <option value="Polygon">Polygon</option>
              <option value="Arbitrum">Arbitrum</option>
              <option value="Optimism">Optimism</option>
            </select>
            <div className="data-type-label">Public Data</div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cyber-btn cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !portfolioData.name || !portfolioData.balance || !portfolioData.chain} 
            className="cyber-btn submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Portfolio"}
          </button>
        </div>
      </div>
    </div>
  );
};

const PortfolioDetailModal: React.FC<{
  portfolio: PortfolioData;
  onClose: () => void;
  decryptedData: number | null;
  setDecryptedData: (value: number | null) => void;
  isDecrypting: boolean;
  decryptData: () => Promise<number | null>;
  renderRiskChart: (portfolio: PortfolioData, decryptedBalance: number | null) => JSX.Element;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ portfolio, onClose, decryptedData, setDecryptedData, isDecrypting, decryptData, renderRiskChart, isConnected, isFhevmInitialized }) => {
  const handleDecrypt = async () => {
    if (!isConnected) {
      return;
    }
    
    if (!isFhevmInitialized) {
      return;
    }
    
    if (decryptedData !== null) { 
      setDecryptedData(null); 
      return; 
    }
    
    const decrypted = await decryptData();
    if (decrypted !== null) {
      setDecryptedData(decrypted);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="portfolio-detail-modal">
        <div className="modal-header">
          <h2>Portfolio Analysis</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="portfolio-info">
            <div className="info-item">
              <span>Portfolio Name:</span>
              <strong>{portfolio.name}</strong>
            </div>
            <div className="info-item">
              <span>Owner:</span>
              <strong>{portfolio.creator.substring(0, 6)}...{portfolio.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date Created:</span>
              <strong>{new Date(portfolio.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Risk Level:</span>
              <strong className={`risk-badge risk-${Math.floor(portfolio.riskLevel)}`}>{portfolio.riskLevel}/10</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Balance Data</h3>
            
            <div className="data-row">
              <div className="data-label">Portfolio Balance:</div>
              <div className="data-value">
                {portfolio.isVerified && portfolio.decryptedValue ? 
                  `$${portfolio.decryptedValue} (Verified)` : 
                  decryptedData !== null ? 
                  `$${decryptedData} (Decrypted)` : 
                  "🔒 FHE Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="cyber-btn decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect to Decrypt
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="cyber-btn decrypt-btn disabled"
                  title="FHEVM initializing..."
                >
                  ⏳ Initializing...
                </button>
              ) : (
                <button 
                  className={`cyber-btn decrypt-btn ${(portfolio.isVerified || decryptedData !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "🔓 Verifying..."
                  ) : portfolio.isVerified ? (
                    "✅ Verified"
                  ) : decryptedData !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Verify Decryption"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Privacy Protection</strong>
                <p>Balance encrypted on-chain. Click "Verify Decryption" for offline decryption with on-chain verification.</p>
                {!isConnected && (
                  <p className="fhe-warning">⚠️ Wallet required for decryption</p>
                )}
              </div>
            </div>
          </div>
          
          {(portfolio.isVerified || decryptedData !== null) && (
            <div className="analysis-section">
              <h3>Privacy Risk Analysis</h3>
              {renderRiskChart(
                portfolio, 
                portfolio.isVerified ? portfolio.decryptedValue || null : decryptedData
              )}
              
              <div className="decrypted-values">
                <div className="value-item">
                  <span>Balance Value:</span>
                  <strong>
                    ${portfolio.isVerified ? 
                      `${portfolio.decryptedValue} (Verified)` : 
                      `${decryptedData} (Decrypted)`
                    }
                  </strong>
                  <span className={`data-badge ${portfolio.isVerified ? 'verified' : 'local'}`}>
                    {portfolio.isVerified ? 'Verified' : 'Local'}
                  </span>
                </div>
                <div className="value-item">
                  <span>Risk Level:</span>
                  <strong>{portfolio.riskLevel}/10</strong>
                  <span className="data-badge public">Public Data</span>
                </div>
              </div>
            </div>
          )}
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cyber-btn close-btn">Close</button>
          {!portfolio.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="cyber-btn verify-btn"
            >
              {isDecrypting ? "Verifying..." : "Verify on-chain"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;