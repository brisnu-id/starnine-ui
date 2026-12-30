// PM2 untuk nuix di VPS. Dipasang ke /home/deploy/srv/nui.nuwaira.id/ecosystem.config.cjs
module.exports = {
	apps: [
		{
			name: 'nuix',
			cwd: '/home/deploy/srv/nui.nuwaira.id/current',
			script: '/home/deploy/srv/nui.nuwaira.id/current/index.js',
			interpreter: '/usr/bin/node',
			exec_mode: 'fork',
			instances: 1,
			max_memory_restart: '256M',
			env: {
				NODE_ENV: 'production',
				HOST: '127.0.0.1',
				PORT: '3016',
				ORIGIN: 'https://starnine.nuwaira.id'
			}
		}
	]
};
