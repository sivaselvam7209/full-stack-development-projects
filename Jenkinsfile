pipeline {
     agent none
 
    environment {
        GIT_REPO = 'https://github.com/thestackly/iCruise-Egypt.git'
        BRANCH = 'test'
 
        DEPLOY_USER = 'ubuntu'
        DEPLOY_HOST = 'YOUR_SERVER_IP'
        DEPLOY_SSH = 'iCruise-Egypt-test-ssh'
 
        REMOTE_BASE = '/home/ubuntu/iCruise-Egypt'
        FRONTEND_DIR = "${REMOTE_BASE}/iCruise-Frontend"
        BACKEND_DIR = "${REMOTE_BASE}/app"
        FRONTEND_BUILD = 'dist'
 
        // No DB settings here — the database connection comes from the .env file
        // that the 'Fetch .env from EC2' stage copies off the deploy host, and
        // alembic reads it from there.

        EMAIL_RECIPIENTS = 'devops@example.com'
    }
 
    stages {
 
    /* ========== 1️⃣ CHECKOUT CODE ========== */
        stage('Checkout Code') {
            agent { label 'iCruise' }
            steps {
                checkout([
                    $class: 'GitSCM',
                    branches: [[name: "*/${BRANCH}"]],
                    userRemoteConfigs: [[url: "${GIT_REPO}", credentialsId: 'your-s3-bucket']]
                ])
            }
        }

  /* ==========  IMPORT .ENV FROM EC2 ========== */
          stage('Fetch .env from EC2') {
               agent { label 'iCruise' }
              steps {
                  sshagent(credentials: ["${DEPLOY_SSH}"]) {
                      sh '''
                      echo "📥 Copying .env from EC2..."
          
                      scp -o StrictHostKeyChecking=no \
                      ${DEPLOY_USER}@${DEPLOY_HOST}:${REMOTE_BASE}/.env .env
          
                      echo "✅ .env copied successfully"
          
                      echo "🔍 Verifying .env..."
                      cat .env || echo "❌ .env not found after copy"
                      '''
        }
    }
}
 
 /* ========== 2️⃣ BUILD FRONTEND ========== */
        stage('Build Frontend') {
            agent { label 'iCruise' }
            steps {
                dir('iCruise-Frontend') {
 
                    sh '''
                        echo "⬆️ Installing Node v22..."
                        curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
                        sudo apt-get install -y nodejs
 
                        node -v
                        npm -v
 
                        echo "📦 Installing dependencies..."
                        npm install
 
                        echo "🏗️ Building frontend..."
                        npm run build
                    '''
 
                    archiveArtifacts artifacts: "${FRONTEND_BUILD}/**", fingerprint: true
                }
            }
        }
 
        /* ========== 3️⃣ DEPLOY TO EC2 ========== */
        stage('Deploy & Migrate') {
            agent { label 'iCruise' }
            steps {
                sshagent(credentials: ["${DEPLOY_SSH}"]) {
                    sh """
                        echo "🚀 Syncing project files to EC2..."
                        ssh -o StrictHostKeyChecking=no ${DEPLOY_USER}@${DEPLOY_HOST} 'mkdir -p ${REMOTE_BASE}'
                        rsync -az \
                          --exclude='**/.venv' \
                          --exclude='**/__pycache__' \
                          --exclude='node_modules' \
                          --exclude='staticfiles' \
                          --rsh='ssh -o StrictHostKeyChecking=no' \
                          ./ ${DEPLOY_USER}@${DEPLOY_HOST}:${REMOTE_BASE}/
 
                        echo "⚙️ Running backend setup & migrations..."
                        ssh -o StrictHostKeyChecking=no ${DEPLOY_USER}@${DEPLOY_HOST} <<'ENDSSH'
                        set -e

                        #Virtual Environment Setup
                        cd ${REMOTE_BASE}
                        python3 -m venv .venv
                        source .venv/bin/activate
                        pip install -r requirements.txt
                        #Datbase migration
                        #alembic revision --autogenerate
                        alembic upgrade head
ENDSSH
                    """
                }
            }
        }
 
        /* ========== 4️⃣ RESTART SERVICES ========== */
        stage('Restart Services') {
            agent { label 'iCruise' }
            steps {
                sshagent(credentials: ["${DEPLOY_SSH}"]) {
                    sh """
                        ssh -o StrictHostKeyChecking=no ${DEPLOY_USER}@${DEPLOY_HOST} <<ENDSSH
                        set -e
 
                        echo "[1/3] Deploying Frontend..."
                        cd ${FRONTEND_DIR}
                        echo "Remove Dist"
                        sudo rm -rf /var/www/html/*
                        sudo cp -r ${FRONTEND_BUILD}/* /var/www/html
                        sudo chown -R www-data:www-data /var/www/html
 
                        echo "🔁 Restarting backend + nginx..."
                        sudo systemctl daemon-reload
                        sudo nginx -t
                        sudo systemctl restart nginx
                        sudo systemctl restart icruise-backend.service || true
 
                        echo "✅ Deployment Complete"
ENDSSH
                    """
                }
            }
        }
    }
 
    post {
        success {
            emailext(
                subject: "✅ iCruise Deployment SUCCESS on ${DEPLOY_HOST}",
                to: "${EMAIL_RECIPIENTS}",
                body: """
                        <h2>Deployment Successful 🎉</h2>
                        <p><b>Server:</b> ${DEPLOY_HOST}</p>
                        <p><b>Branch:</b> ${BRANCH}</p>
                        <p>Frontend + Backend deployed successfully.</p>
                        <p>Timestamp: ${new Date()}</p>
                """
            )
        }
        failure {
            emailext(
                subject: "❌ iCruise Deployment FAILED on ${DEPLOY_HOST}",
                to: "${EMAIL_RECIPIENTS}",
                body: """
                        <h2>Deployment Failed 🚨</h2>
                        <p><b>Server:</b> ${DEPLOY_HOST}</p>
                        <p><b>Branch:</b> ${BRANCH}</p>
                        <p>Please check Jenkins logs for details.</p>
                        <p>Timestamp: ${new Date()}</p>
                """
            )
        }
    }
}
